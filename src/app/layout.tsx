import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/geist/index.css'
import '@fontsource-variable/geist-mono/index.css'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import '@fontsource-variable/instrument-sans/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import './global.css'
import './landing.css'
export const metadata: Metadata = {
  title:'Repo Reverb — Explore a GitHub repository',
  description:'Turn a public GitHub link into a project guide, a narrated one- or two-minute video, and a presenter script.',
  icons:{ icon:'/mark.svg' }
}
export const viewport:Viewport={themeColor:'#030303', colorScheme:'dark'}
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en" suppressHydrationWarning><body>{children}</body></html>
}
