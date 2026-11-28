/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Identidade Cemavi: 600 e o vermelho medido no logo (#F00306).
        marca: {
          50: '#FFF1F1',
          100: '#FFE0E0',
          200: '#FFC6C7',
          300: '#FF9B9D',
          400: '#FF5F62',
          500: '#FA2A2D',
          600: '#F00306',
          700: '#C20005',
          800: '#A00307',
          900: '#840A0D',
          950: '#480002',
        },
        // Detalhe amarelo do logo (fita e botao).
        destaque: '#FFC400',
        // Fundo claro levemente quente.
        papel: '#FAF7F7',
        // Status "atrasado": bordo, para nao se confundir com a cor da marca.
        atraso: {
          50: '#FFF1F3',
          100: '#FFE4E8',
          200: '#FECDD6',
          300: '#FDA4B4',
          400: '#FB7190',
          500: '#E11D48',
          600: '#BE123C',
          700: '#9F1239',
          800: '#881337',
          900: '#6F1230',
          950: '#3F0617',
        },
      },
    },
  },
  plugins: [],
}
