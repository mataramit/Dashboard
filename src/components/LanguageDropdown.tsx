import React from 'react';
import { ChevronDown } from 'lucide-react';
import { BILINGUAL_LANGUAGES } from '../constants/languages';

interface LanguageDropdownProps {
  id: string;
  label: string;
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
}

export const LanguageDropdown: React.FC<LanguageDropdownProps> = ({
  id,
  label,
  value,
  onChange,
  disabled = false,
}) => {
  return (
    <div className="flex-1 min-w-0">
      <label
        htmlFor={id}
        className="block text-[11px] font-medium text-slate-300 mb-1 px-0.5 truncate"
      >
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-h-[44px] appearance-none rounded-xl border border-[#254578] bg-[#132B52] pl-3 pr-8 py-2 text-sm font-semibold text-white transition-colors hover:border-[#D4A853]/60 focus:border-[#D4A853] focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 disabled:opacity-60 truncate cursor-pointer"
        >
          {BILINGUAL_LANGUAGES.map((lang) => (
            <option
              key={lang.code}
              value={lang.code}
              className="bg-[#0E2242] text-slate-100"
            >
              {lang.labelId} — {lang.nativeLabel}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#E7C675]"
        />
      </div>
    </div>
  );
};
