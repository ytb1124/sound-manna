import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { koCatalog } from './scripts/ko-catalog.ts'

// https://vite.dev/config/
export default defineConfig({
  // koCatalog: 관리자 문구 수정 화면(#/admin)에 보여 줄 한국어 문구 목록을 소스에서 뽑는다
  plugins: [react(), koCatalog(fileURLToPath(new URL('./src', import.meta.url)))],
  // 사이트는 soundmanna.site 맨 위에 있고, 주소는 # 없는 방식(/room/hbd)을 쓴다. 그래서 파일 경로는 / 기준.
  // GitHub Pages에 없는 경로로 들어오면 public/404.html이 /?p=경로 로 넘기고, src/main.tsx가 주소를 되돌린다.
  base: '/',
})
