import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

interface ModulePlaceholderPageProps {
  title: string;
  subtitle: string;
  phase: string;
  icon: LucideIcon;
  plannedFeatures: string[];
}

export default function ModulePlaceholderPage({
  title,
  subtitle,
  phase,
  icon: Icon,
  plannedFeatures,
}: ModulePlaceholderPageProps) {
  const navigate = useNavigate();

  return (
    <div className="mx-auto max-w-3xl py-4">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-navy-900 text-white shadow-sm">
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                <Sparkles className="h-3 w-3" />
                {phase}
              </span>
              <h2 className="mt-1.5 text-xl font-bold text-navy-900">
                {title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-navy-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Về Dashboard
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">
          {subtitle}
        </p>

        <div className="mt-6 rounded-xl border border-slate-100 bg-slate-50/80 p-5">
          <p className="text-xs font-bold tracking-wide text-navy-900 uppercase">
            Tính năng sẽ triển khai ở bước tiếp theo
          </p>
          <ul className="mt-3 space-y-2.5">
            {plannedFeatures.map((feature) => (
              <li
                key={feature}
                className="flex items-start gap-2.5 text-sm text-slate-700"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}