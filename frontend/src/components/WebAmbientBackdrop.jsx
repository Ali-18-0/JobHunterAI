import React from "react";

const SKY_BUBBLES = [
  { left: "6%", top: "18%", size: 12, delay: "0s", dur: "6.5s", color: "rgba(14, 165, 233, 0.42)" },
  { left: "14%", top: "64%", size: 18, delay: "1.1s", dur: "8.2s", color: "rgba(56, 189, 248, 0.36)" },
  { left: "23%", top: "36%", size: 9, delay: "2.3s", dur: "5.8s", color: "rgba(2, 132, 199, 0.34)" },
  { left: "32%", top: "78%", size: 15, delay: "0.7s", dur: "7.5s", color: "rgba(14, 165, 233, 0.38)" },
  { left: "42%", top: "22%", size: 11, delay: "1.9s", dur: "6.8s", color: "rgba(125, 211, 252, 0.55)" },
  { left: "53%", top: "58%", size: 16, delay: "0.4s", dur: "8.0s", color: "rgba(56, 189, 248, 0.40)" },
  { left: "64%", top: "28%", size: 10, delay: "2.6s", dur: "6.2s", color: "rgba(2, 132, 199, 0.35)" },
  { left: "73%", top: "72%", size: 20, delay: "1.4s", dur: "8.8s", color: "rgba(56, 189, 248, 0.34)" },
  { left: "82%", top: "19%", size: 13, delay: "0.9s", dur: "7.0s", color: "rgba(14, 165, 233, 0.42)" },
  { left: "90%", top: "52%", size: 14, delay: "2.0s", dur: "7.4s", color: "rgba(125, 211, 252, 0.50)" },
  { left: "48%", top: "84%", size: 8, delay: "1.6s", dur: "5.6s", color: "rgba(2, 132, 199, 0.38)" },
  { left: "88%", top: "82%", size: 11, delay: "2.9s", dur: "6.9s", color: "rgba(14, 165, 233, 0.36)" },
];

/**
 * Smooth, GPU-accelerated Sky Blue animated background for the JobHunter AI web workspace.
 * Features layered sky-blue aurora glows, 3 fluid wave ribbons, and shimmering floating bubbles.
 * Respects prefers-reduced-motion and stays strictly behind content (pointer-events-none).
 */
export default function WebAmbientBackdrop({ variant = "light" }) {
  const isVivid = variant === "tinted";

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none transition-colors duration-500"
      style={{
        background: isVivid
          ? "linear-gradient(145deg, #d8f1ff 0%, #bae6fd 42%, #9bdaf9 76%, #d2eeff 100%)"
          : "linear-gradient(150deg, #f0f9ff 0%, #e0f2fe 45%, #d6effe 80%, #eef8ff 100%)",
      }}
    >
      {/* Sky Blue Luminous Aurora Orbs */}
      <div
        className="jh-orb-drift-fast-a absolute -top-24 -left-20 w-[520px] h-[520px] rounded-full blur-3xl"
        style={{
          opacity: isVivid ? 0.9 : 0.65,
          background:
            "radial-gradient(circle, rgba(14, 165, 233, 0.42) 0%, rgba(56, 189, 248, 0.22) 50%, transparent 74%)",
        }}
      />
      <div
        className="jh-orb-drift-fast-b absolute top-1/4 -right-24 w-[540px] h-[540px] rounded-full blur-3xl"
        style={{
          opacity: isVivid ? 0.85 : 0.6,
          background:
            "radial-gradient(circle, rgba(2, 132, 199, 0.34) 0%, rgba(125, 211, 252, 0.24) 52%, transparent 74%)",
        }}
      />
      <div
        className="jh-orb-drift-fast-a absolute -bottom-28 left-1/3 w-[500px] h-[500px] rounded-full blur-3xl"
        style={{
          opacity: isVivid ? 0.82 : 0.55,
          background:
            "radial-gradient(circle, rgba(56, 189, 248, 0.40) 0%, rgba(14, 165, 233, 0.18) 54%, transparent 75%)",
        }}
      />

      {/* Top Sky-Blue Flowing Wave */}
      <svg
        className="jh-wave-slide-fast-a absolute top-[6%] left-0 w-[200%] h-64"
        style={{ opacity: isVivid ? 0.85 : 0.6 }}
        viewBox="0 0 1440 220"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="jhSkyWaveTop" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.42" />
            <stop offset="50%" stopColor="#0ea5e9" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.42" />
          </linearGradient>
        </defs>
        <path
          d="M0,115 C180,35 360,185 540,115 C720,35 900,185 1080,115 C1260,35 1350,155 1440,115 L1440,220 L0,220 Z"
          fill="url(#jhSkyWaveTop)"
        />
      </svg>

      {/* Mid Counter-Flowing Sky Ribbon */}
      <svg
        className="jh-wave-slide-fast-b absolute top-[40%] left-0 w-[200%] h-60"
        style={{ opacity: isVivid ? 0.78 : 0.52 }}
        viewBox="0 0 1440 220"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="jhSkyWaveMid" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.48" />
            <stop offset="50%" stopColor="#0284c7" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.48" />
          </linearGradient>
        </defs>
        <path
          d="M0,120 C240,195 480,45 720,120 C960,195 1200,45 1440,120 L1440,220 L0,220 Z"
          fill="url(#jhSkyWaveMid)"
        />
      </svg>

      {/* Bottom Deep Sky-Blue Ocean Wave */}
      <svg
        className="jh-wave-slide-fast-a absolute bottom-0 left-0 w-[200%] h-72"
        style={{ opacity: isVivid ? 0.9 : 0.65 }}
        viewBox="0 0 1440 240"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="jhSkyWaveBottom" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.38" />
            <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.38" />
          </linearGradient>
        </defs>
        <path
          d="M0,135 C240,210 480,55 720,135 C960,210 1200,55 1440,135 L1440,240 L0,240 Z"
          fill="url(#jhSkyWaveBottom)"
        />
      </svg>

      {/* Shimmering Floating Sky-Blue Bubbles */}
      {SKY_BUBBLES.map((b, idx) => (
        <span
          key={idx}
          className="jh-particle-float absolute rounded-full"
          style={{
            left: b.left,
            top: b.top,
            width: `${b.size}px`,
            height: `${b.size}px`,
            backgroundColor: b.color,
            boxShadow: `0 0 14px ${b.color}`,
            animationDelay: b.delay,
            animationDuration: b.dur,
          }}
        />
      ))}
    </div>
  );
}
