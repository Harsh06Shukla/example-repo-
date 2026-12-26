/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        earth: {
          50: "#F6F7F2",
          100: "#ECEFE4",
          200: "#DCE1CE",
          300: "#C1CBAE",
          800: "#2C3527",
          900: "#1B2218",
        },
        forest: {
          50: "#ECFDF3",
          100: "#D1FAE5",
          600: "#16A34A",
          700: "#166534",
          800: "#14532D",
          900: "#0D3B20",
        },
        harvest: {
          50: "#FFFBEB",
          100: "#FEF3C7",
          500: "#F59E0B",
          600: "#D97706",
          700: "#B45309",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "var(--font-hindi)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
