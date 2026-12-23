import httpx


async def _fetch_openai_compatible_models(
    client: httpx.AsyncClient,
    models_url: str,
    api_key: str,
    provider: str,
) -> list[str]:
    try:
        headers = {}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        resp = await client.get(models_url, headers=headers)
        if resp.status_code == 200:
            items = resp.json().get("data", [])
            blocked = ("whisper", "guard", "tts", "playai", "distil-whisper", "embed", "rerank", "vision-only")
            models = []
            for m in items:
                mid = m.get("id", "")
                if not mid or any(b in mid.lower() for b in blocked):
                    continue
                if provider == "openrouter":
                    # Only keep free models on OpenRouter so user never hits billing errors
                    if ":free" not in mid.lower():
                        continue
                models.append(mid)

            models.sort(
                key=lambda x: (
                    0 if "llama-4" in x.lower() else
                    1 if "llama-3.3" in x.lower() or "deepseek" in x.lower() else
                    2 if "llama" in x.lower() or "qwen" in x.lower() else
                    3
                )
            )
            return models
    except Exception:
        pass
    return []


async def _fetch_gemini_models(client: httpx.AsyncClient, api_key: str) -> list[str]:
    try:
        resp = await client.get(
            f"https://generativelanguage.googleapis.com/v1beta/models?key={api_key}"
        )
        if resp.status_code == 200:
            items = resp.json().get("models", [])
            models = [
                m["name"].replace("models/", "")
                for m in items
                if "generateContent" in m.get("supportedGenerationMethods", [])
                and "embedding" not in m.get("name", "").lower()
            ]
            models.sort(
                key=lambda x: (
                    0 if "flash" in x.lower() else
                    1 if "pro" in x.lower() else
                    2
                )
            )
            return models
    except Exception:
        pass
    return []


async def _fetch_ollama_models(client: httpx.AsyncClient, base_url: str) -> list[str]:
    try:
        resp = await client.get(f"{base_url.rstrip('/')}/api/tags")
        if resp.status_code == 200:
            items = resp.json().get("models", [])
            return [m["name"] for m in items if m.get("name")]
    except Exception:
        pass
    return []


async def call_llm(
    provider: str,
    api_key: str,
    model: str,
    prompt: str,
    system_instruction: str = "You are a helpful AI assistant.",
    json_mode: bool = False,
) -> str:
    """
    Universal async LLM caller supporting:
      - Google Gemini API
      - Groq Cloud API
      - OpenRouter (:free models)
      - NVIDIA NIM API
      - Ollama (Local PC / Custom Endpoint)
    With automatic live model discovery & fallback.
    """
    provider = (provider or "gemini").strip().lower()
    api_key = (api_key or "").strip()
    requested_model = (model or "").strip()

    if provider != "ollama" and not api_key:
        raise ValueError(f"AI API Key is missing for {provider.upper()}. Please enter your API Key in Settings.")

    # 1. OpenAI-Compatible Cloud Providers (Groq, OpenRouter, NVIDIA NIM)
    openai_providers = {
        "groq": {
            "chat_url": "https://api.groq.com/openai/v1/chat/completions",
            "models_url": "https://api.groq.com/openai/v1/models",
            "fallbacks": ["meta-llama/llama-4-scout-17b-16e-instruct", "llama-3.3-70b-versatile"],
            "extra_headers": {},
        },
        "openrouter": {
            "chat_url": "https://openrouter.ai/api/v1/chat/completions",
            "models_url": "https://openrouter.ai/api/v1/models",
            "fallbacks": [
                "meta-llama/llama-3.3-70b-instruct:free",
                "deepseek/deepseek-r1-0528:free",
                "google/gemma-3-27b-it:free",
            ],
            "extra_headers": {
                "HTTP-Referer": "http://localhost:5173",
                "X-Title": "JobHunter AI",
            },
        },
        "nvidia": {
            "chat_url": "https://integrate.api.nvidia.com/v1/chat/completions",
            "models_url": "https://integrate.api.nvidia.com/v1/models",
            "fallbacks": [
                "meta/llama-3.3-70b-instruct",
                "deepseek-ai/deepseek-r1",
                "nvidia/llama-3.1-nemotron-70b-instruct",
            ],
            "extra_headers": {},
        },
    }

    if provider in openai_providers:
        cfg = openai_providers[provider]
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            **cfg["extra_headers"],
        }

        async with httpx.AsyncClient(timeout=40.0) as client:
            live_models = await _fetch_openai_compatible_models(
                client, cfg["models_url"], api_key, provider
            )
            candidates = []
            if requested_model and requested_model != "auto":
                candidates.append(requested_model)
            for m in live_models:
                if m not in candidates:
                    candidates.append(m)
            for m in cfg["fallbacks"]:
                if m not in candidates:
                    candidates.append(m)

            last_error = f"No {provider.upper()} models available."
            for candidate_model in candidates[:6]:
                payload = {
                    "model": candidate_model,
                    "messages": [
                        {"role": "system", "content": system_instruction},
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": 0.2,
                }
                if json_mode:
                    payload["response_format"] = {"type": "json_object"}

                resp = await client.post(cfg["chat_url"], headers=headers, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    return data["choices"][0]["message"]["content"].strip()

                last_error = f"{provider.upper()} API Error ({resp.status_code}) on `{candidate_model}`: {resp.text[:220]}"
                if resp.status_code in (401, 403):
                    raise RuntimeError(last_error)

            raise RuntimeError(last_error)

    # 2. Ollama (Local Unlimited Free — api_key field optionally holds custom URL, default http://localhost:11434)
    if provider == "ollama":
        base_url = api_key if api_key.startswith("http") else "http://localhost:11434"
        chat_url = f"{base_url.rstrip('/')}/v1/chat/completions"

        async with httpx.AsyncClient(timeout=60.0) as client:
            live_models = await _fetch_ollama_models(client, base_url)
            candidates = []
            if requested_model and requested_model != "auto":
                candidates.append(requested_model)
            for m in live_models:
                if m not in candidates:
                    candidates.append(m)
            if not candidates:
                candidates = ["llama3.2:3b", "qwen2.5:3b", "llama3.1:8b"]

            last_error = "Could not connect to Ollama. Make sure Ollama is running on http://localhost:11434."
            for candidate_model in candidates[:4]:
                payload = {
                    "model": candidate_model,
                    "messages": [
                        {"role": "system", "content": system_instruction},
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": 0.2,
                }
                if json_mode:
                    payload["response_format"] = {"type": "json_object"}

                try:
                    resp = await client.post(chat_url, json=payload)
                    if resp.status_code == 200:
                        data = resp.json()
                        return data["choices"][0]["message"]["content"].strip()
                    last_error = f"Ollama Error ({resp.status_code}) on `{candidate_model}`: {resp.text[:200]}"
                except Exception as e:
                    last_error = f"Ollama Connection Failed ({base_url}): {str(e)}"
                    break

            raise RuntimeError(last_error)

    # 3. Default: Google Gemini REST API
    async with httpx.AsyncClient(timeout=35.0) as client:
        live_models = await _fetch_gemini_models(client, api_key)
        candidates = []
        if requested_model and requested_model != "auto":
            candidates.append(requested_model)
        for m in live_models:
            if m not in candidates:
                candidates.append(m)
        if not candidates:
            candidates = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"]

        last_error = "No Gemini models available."
        for candidate_model in candidates[:5]:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{candidate_model}:generateContent?key={api_key}"
            generation_config = {"temperature": 0.2}
            if json_mode:
                generation_config["responseMimeType"] = "application/json"

            payload = {
                "systemInstruction": {"parts": [{"text": system_instruction}]},
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": generation_config,
            }

            resp = await client.post(url, headers={"Content-Type": "application/json"}, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                cands = data.get("candidates", [])
                if cands:
                    parts = cands[0].get("content", {}).get("parts", [])
                    return "".join(p.get("text", "") for p in parts).strip()

            last_error = f"Gemini API Error ({resp.status_code}) on `{candidate_model}`: {resp.text[:220]}"
            if resp.status_code in (400, 401, 403) and "API_KEY_INVALID" in resp.text:
                raise RuntimeError(last_error)

        raise RuntimeError(last_error)


async def test_llm_connection(provider: str, api_key: str, model: str) -> dict:
    """
    Quick health check when user clicks 'Test AI Connection' in Settings.
    """
    try:
        reply = await call_llm(
            provider=provider,
            api_key=api_key,
            model=model,
            prompt="Reply with exactly: Connected and ready!",
            system_instruction="You are a concise verification bot.",
            json_mode=False,
        )
        return {"ok": True, "reply": reply}
    except Exception as e:
        return {"ok": False, "error": str(e)}
