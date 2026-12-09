import React from 'react';

interface SignalBarsProps {
  status: 'online' | 'degraded' | 'offline' | 'checking';
  latencyMs: number | null;
  size?: 'sm' | 'lg';
  surface?: 'light' | 'dark';
}

export const SignalBars: React.FC<SignalBarsProps> = ({
  status,
  latencyMs,
  size = 'sm',
  surface = 'dark',
}) => {
  let activeBars = 0;
  let activeColorClass = surface === 'dark' ? 'bg-white/40' : 'bg-slate-300';

  if (status === 'checking' && latencyMs === null) {
    activeBars = 2;
    activeColorClass = surface === 'dark' ? 'bg-white/60' : 'bg-slate-400';
  } else if (status === 'offline' || latencyMs === null) {
    activeBars = 0;
    activeColorClass = surface === 'dark' ? 'bg-red-400' : 'bg-red-600';
  } else if (latencyMs <= 120) {
    activeBars = 4;
    activeColorClass = surface === 'dark' ? 'bg-emerald-400' : 'bg-emerald-600';
  } else if (latencyMs <= 240) {
    activeBars = 3;
    activeColorClass = surface === 'dark' ? 'bg-emerald-400' : 'bg-emerald-600';
  } else if (latencyMs <= 420) {
    activeBars = 2;
    activeColorClass = surface === 'dark' ? 'bg-amber-400' : 'bg-amber-600';
  } else {
    activeBars = 1;
    activeColorClass = surface === 'dark' ? 'bg-red-400' : 'bg-red-600';
  }

  const inactiveColorClass = surface === 'dark' ? 'bg-white/20' : 'bg-slate-200';

  const heights =
    size === 'lg'
      ? ['h-3', 'h-4.5', 'h-6', 'h-8']
      : ['h-2', 'h-3', 'h-4', 'h-5'];
  const barWidth = size === 'lg' ? 'w-1.5 rounded-sm' : 'w-1.5 rounded-xs';
  const gap = size === 'lg' ? 'gap-1.5' : 'gap-1';

  return (
    <div
      className={`inline-flex items-end ${gap}`}
      role="img"
      aria-label={`Kekuatan sinyal ${activeBars} dari 4 batang`}
    >
      {heights.map((h, idx) => {
        const barIndex = idx + 1;
        const isFilled = barIndex <= activeBars;
        return (
          <span
            key={barIndex}
            className={`${barWidth} ${h} transition-colors duration-200 ${
              isFilled ? activeColorClass : inactiveColorClass
            }`}
          />
        );
      })}
    </div>
  );
};
