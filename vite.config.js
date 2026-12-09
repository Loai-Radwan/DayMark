import { defineConfig, loadEnv  } from 'vite';
import react from '@vitejs/plugin-react';

// Set VITE_BASE_PATH to '/repository-name/' for a project GitHub Pages site.
// Use '/' for a custom domain or username.github.io repository.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    base: '/DayMark/',
    plugins: [react()],
    server: {
      proxy: {
        '/api': 'http://localhost:3001'
      }
    }
  };
});
