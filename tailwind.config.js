/** @type {import('tailwindcss').Config} */
const plugin = require('tailwindcss/plugin');

module.exports = {
  // تم تیره با data-theme="dark" روی <html> فعال می‌شود (همان مکانیزم قبلی theme-init.js)
  darkMode: ['selector', '[data-theme="dark"]'],

  content: [
    './*.html',
    './js/**/*.js',
    './tests/**/*.html',
    // کلاس‌های قدیمی که هنوز در فایل‌های JS استفاده می‌شوند.
    // بعد از تبدیل JS به کلاس‌های استاندارد، این فایل را حذف کنید.
    './legacy-classes.txt',
  ],

  theme: {
    fontFamily: {
      sans: ['Vazirmatn', 'Tahoma', 'sans-serif'],
    },

    // اندازه‌ها بدون line-height تا ظاهر قبلی صفحه‌ها تغییر نکند
    fontSize: {
      xs: '12px',
      sm: '14px',
      base: '16px',
      lg: '18px',
      xl: '20px',
      '2xl': '24px',
      '3xl': '30px',
    },

    extend: {
      // breakpointهای max-width با همان عددهای قبلی
      // ترتیب مهم است: از بزرگ به کوچک
      screens: {
        'xl-down': { max: '1000px' },
        'lg-down': { max: '900px' },
        'md-down': { max: '760px' },
        'sm-down': { max: '640px' },
        'xs-down': { max: '480px' },
        'lg-up': { min: '901px' },
      },

      // رنگ‌ها به متغیرهای CSS وصل‌اند؛ مقدار روشن/تیره در پلاگین پایین تعریف شده
      colors: {
        page: 'var(--background)',
        surface: { DEFAULT: 'var(--surface)', alt: 'var(--surface-secondary)' },
        ink: {
          DEFAULT: 'var(--text-primary)',
          soft: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
        },
        line: 'var(--border)',
        navy: 'var(--navy)',
        primary: { DEFAULT: 'var(--primary)', hover: 'var(--primary-hover)' },
        cyan: { DEFAULT: 'var(--cyan)', text: 'var(--cyan-text)' },
        violet: 'var(--violet)',
        success: 'var(--success)',
        warning: 'var(--warning)',
        danger: 'var(--danger)',
        info: 'var(--info)',
        inverse: {
          ink: 'var(--inverse-ink)',
          text: 'var(--inverse-text)',
          muted: 'var(--inverse-muted)',
          subtle: 'var(--inverse-subtle)',
        },
        hero: {
          border: 'var(--hero-border)',
          core: 'var(--hero-core)',
          label: 'var(--hero-label)',
          line: 'var(--hero-line)',
          accent: 'var(--hero-accent)',
          'accent-soft': 'var(--hero-accent-soft)',
          'core-text': 'var(--hero-core-text)',
        },
        badge: {
          'blue-text': 'var(--blue-badge-text)',
          'blue-bg': 'var(--blue-badge-bg)',
          'violet-text': 'var(--violet-badge-text)',
          'violet-bg': 'var(--violet-badge-bg)',
        },
        btn: {
          primary: 'var(--button-primary-bg)',
          'primary-text': 'var(--button-primary-text)',
          light: 'var(--button-light-bg)',
          'light-text': 'var(--button-light-text)',
          'light-hover': 'var(--button-light-hover)',
        },
      },

      borderRadius: {
        'ui-sm': 'var(--radius-sm)',
        'ui-md': 'var(--radius-md)',
        'ui-lg': 'var(--radius-lg)',
      },

      boxShadow: {
        soft: 'var(--shadow-sm)',
        lifted: 'var(--shadow-md)',
        focus: 'var(--focus-ring)',
      },

      maxWidth: { content: 'var(--content-width)' },
    },
  },

  plugins: [
    // مقدار متغیرهای تم (روشن و تیره) — تنها جایی که رنگ خام نوشته می‌شود
    plugin(function ({ addBase }) {
      addBase({
        ':root': {
          colorScheme: 'light',
          '--background': '#f8fafc',
          '--surface': '#fff',
          '--surface-secondary': '#f1f5f9',
          '--text-primary': '#0f172a',
          '--text-secondary': '#475569',
          '--text-muted': '#64748b',
          '--border': '#e2e8f0',
          '--navy': '#101828',
          '--primary': '#2563eb',
          '--primary-hover': '#1d4ed8',
          '--cyan': '#0891b2',
          '--cyan-text': '#0e7490',
          '--violet': '#7c3aed',
          '--success': '#15803d',
          '--warning': '#b45309',
          '--danger': '#b91c1c',
          '--info': '#0369a1',
          '--white': '#fff',
          '--inverse-ink': '#101828',
          '--inverse-text': '#f8fafc',
          '--inverse-muted': '#cbd5e1',
          '--inverse-subtle': '#e2e8f0',
          '--hero-border': '#263a59',
          '--hero-core': '#14253b',
          '--hero-label': '#17263b',
          '--hero-line': '#52647a',
          '--hero-accent': '#67e8f9',
          '--hero-accent-soft': '#a5f3fc',
          '--hero-core-text': '#e0faff',
          '--blue-badge-text': '#075985',
          '--blue-badge-bg': '#e0f2fe',
          '--violet-badge-text': '#7c3aed',
          '--violet-badge-bg': '#f3e8ff',
          '--theme-track-off': '#cbd5e1',
          '--theme-track-dark-border': '#47617c',
          '--theme-track-dark-bg': '#1d4e89',
          '--theme-thumb-text': '#475569',
          '--button-primary-bg': 'var(--primary)',
          '--button-primary-text': '#fff',
          '--button-primary-dark-bg': '#93c5fd',
          '--button-primary-dark-text': '#081426',
          '--button-light-bg': '#f8fafc',
          '--button-light-text': 'var(--inverse-ink)',
          '--button-light-hover': '#e2e8f0',
          '--modal-backdrop': 'rgb(8 16 32 / 62%)',
          '--hero-glow': 'rgb(8 145 178 / 12%)',
          '--shadow-sm': '0 2px 8px rgb(15 23 42 / 5%)',
          '--shadow-md': '0 12px 32px rgb(15 23 42 / 8%)',
          '--radius-sm': '10px',
          '--radius-md': '16px',
          '--radius-lg': '22px',
          '--content-width': '1160px',
          '--focus-ring': '0 0 0 3px rgb(37 99 235 / 20%)',
          '--category-glass-bg': 'rgb(16 24 40 / 78%)',
          '--category-glass-border': 'rgb(248 250 252 / 25%)',
          '--category-glass-text': '#f8fafc',
        },
        '[data-theme="dark"]': {
          colorScheme: 'dark',
          '--background': '#0b1120',
          '--surface': '#111827',
          '--surface-secondary': '#1e293b',
          '--text-primary': '#f1f5f9',
          '--text-secondary': '#cbd5e1',
          '--text-muted': '#a1aec0',
          '--border': '#334155',
          '--primary': '#60a5fa',
          '--primary-hover': '#bfdbfe',
          '--cyan': '#22d3ee',
          '--cyan-text': '#67e8f9',
          '--violet': '#a78bfa',
          '--success': '#4ade80',
          '--warning': '#fbbf24',
          '--danger': '#f87171',
          '--info': '#38bdf8',
          '--blue-badge-text': '#bae6fd',
          '--blue-badge-bg': '#123249',
          '--violet-badge-text': '#ddd6fe',
          '--violet-badge-bg': '#352453',
          '--theme-track-off': '#64748b',
          // دکمهٔ اصلی در تم تیره
          '--button-primary-bg': '#93c5fd',
          '--button-primary-text': '#081426',
          '--shadow-sm': '0 2px 8px rgb(0 0 0 / 14%)',
          '--shadow-md': '0 12px 32px rgb(0 0 0 / 24%)',
          '--focus-ring': '0 0 0 3px rgb(96 165 250 / 28%)',
          '--category-glass-bg': 'rgb(11 17 32 / 82%)',
          '--category-glass-border': 'rgb(161 174 192 / 25%)',
          '--category-glass-text': '#f1f5f9',
        },
      });
    }),
  ],
};
