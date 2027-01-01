import React from "react";

const FLOATING_NODES = [
  { left: "7%", top: "16%", size: 8, dur: "11s", delay: "0s" },
  { left: "18%", top: "74%", size: 11, dur: "14s", delay: "1.4s" },
  { left: "31%", top: "24%", size: 6, dur: "10s", delay: "0.7s" },
  { left: "44%", top: "82%", size: 10, dur: "13s", delay: "2.1s" },
  { left: "58%", top: "14%", size: 9, dur: "12s", delay: "0.5s" },
  { left: "71%", top: "68%", size: 12, dur: "15s", delay: "1.8s" },
  { left: "84%", top: "22%", size: 7, dur: "11.5s", delay: "0.9s" },
  { left: "92%", top: "78%", size: 9, dur: "13.5s", delay: "2.5s" },
  { left: "26%", top: "52%", size: 7, dur: "12.5s", delay: "1.1s" },
  { left: "63%", top: "44%", size: 8, dur: "10.5s", delay: "2.8s" },
];

export default function RoyalGreenAuthBackdrop({ isAdmin = false, isDark = false }) {
  const baseGradient = isDark
    ? "linear-gradient(145deg, #041A12 0%, #072219 48%, #09131F 100%)"
    : isAdmin
    ? "linear-gradient(145deg, #F4FAF7 0%, #EDF7F2 48%, #FEF9EC 100%)"
    : "linear-gradient(145deg, #EEF8F3 0%, #E3F5EC 46%, #F6FBF8 100%)";

  const orb1Bg = isAdmin
    ? "radial-gradient(circle, rgba(217, 119, 6, 0.24) 0%, rgba(217, 119, 6, 0.06) 52%, transparent 74%)"
    : isDark
    ? "radial-gradient(circle, rgba(22, 128, 88, 0.36) 0%, rgba(11, 79, 53, 0.14) 55%, transparent 75%)"
    : "radial-gradient(circle, rgba(11, 79, 53, 0.22) 0%, rgba(22, 128, 88, 0.09) 52%, transparent 75%)";

  const orb2Bg = isDark
    ? "radial-gradient(circle, rgba(16, 185, 129, 0.24) 0%, rgba(6, 56, 37, 0.12) 55%, transparent 75%)"
    : "radial-gradient(circle, rgba(22, 128, 88, 0.22) 0%, rgba(16, 185, 129, 0.08) 54%, transparent 74%)";

  const orb3Bg = isAdmin
    ? "radial-gradient(circle, rgba(11, 79, 53, 0.2) 0%, rgba(245, 158, 11, 0.07) 52%, transparent 75%)"
    : "radial-gradient(circle, rgba(52, 211, 153, 0.2) 0%, rgba(11, 79, 53, 0.07) 55%, transparent 75%)";

  const gridStroke = isDark
    ? "rgba(110, 231, 183, 0.07)"
    : "rgba(11, 79, 53, 0.065)";

  const nodeColor = isDark
    ? "rgba(110, 231, 183, 0.34)"
    : isAdmin
    ? "rgba(217, 119, 6, 0.28)"
    : "rgba(11, 79, 53, 0.22)";

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
      style={{ background: baseGradient }}
    >
      {/* Subtle geometric dot/grid mesh */}
      <div
        className="absolute inset-0 opacity-85"
        style={{
          backgroundImage: `radial-gradient(${gridStroke} 1.25px, transparent 1.25px)`,
          backgroundSize: "30px 30px",
        }}
      />

      {/* Slowly drifting GPU-accelerated Royal Green aurora orbs */}
      <div
        className="jh-auth-orb-1 absolute -top-28 -left-24 w-[420px] h-[420px] sm:w-[540px] sm:h-[540px] rounded-full blur-3xl"
        style={{ background: orb1Bg }}
      />
      <div
        className="jh-auth-orb-2 absolute top-[32%] -right-28 w-[380px] h-[380px] sm:w-[500px] sm:h-[500px] rounded-full blur-3xl"
        style={{ background: orb2Bg }}
      />
      <div
        className="jh-auth-orb-3 absolute -bottom-32 left-[24%] w-[400px] h-[400px] sm:w-[520px] sm:h-[520px] rounded-full blur-3xl"
        style={{ background: orb3Bg }}
      />

      {/* Gentle gliding wave ribbons */}
      <div className="absolute inset-x-0 bottom-0 h-44 sm:h-56 overflow-hidden opacity-60">
        <div className="jh-wave-slide-a flex w-[200%] h-full">
          {[0, 1].map((idx) => (
            <svg
              key={`auth-wave-a-${idx}`}
              viewBox="0 0 1440 220"
              preserveAspectRatio="none"
              className="w-1/2 h-full shrink-0"
            >
              <path
                d="M0,120 C240,180 480,55 720,115 C960,175 1200,70 1440,120 L1440,220 L0,220 Z"
                fill={isDark ? "rgba(22, 128, 88, 0.14)" : "rgba(11, 79, 53, 0.08)"}
              />
            </svg>
          ))}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 h-32 sm:h-44 overflow-hidden opacity-50">
        <div className="jh-wave-slide-b flex w-[200%] h-full">
          {[0, 1].map((idx) => (
            <svg
              key={`auth-wave-b-${idx}`}
              viewBox="0 0 1440 220"
              preserveAspectRatio="none"
              className="w-1/2 h-full shrink-0"
            >
              <path
                d="M0,145 C300,85 560,195 860,125 C1120,65 1290,160 1440,135 L1440,220 L0,220 Z"
                fill={isDark ? "rgba(16, 185, 129, 0.1)" : "rgba(22, 128, 88, 0.075)"}
              />
            </svg>
          ))}
        </div>
      </div>

      {/* Subtle floating geometric particles */}
      {FLOATING_NODES.map((n, idx) => (
        <span
          key={idx}
          className="jh-particle-float absolute rounded-full"
          style={{
            left: n.left,
            top: n.top,
            width: `${n.size}px`,
            height: `${n.size}px`,
            backgroundColor: nodeColor,
            animationDuration: n.dur,
            animationDelay: n.delay,
            animationIterationCount: "infinite",
          }}
        />
      ))}
    </div>
  );
}
