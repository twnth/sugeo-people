import type { Config } from 'tailwindcss'
export default { content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'], theme: { extend: { colors: { ink: '#233c32', leaf: '#29835e', cream: '#f7f6f0', mist: '#eaf3e9' } } }, plugins: [] } satisfies Config
