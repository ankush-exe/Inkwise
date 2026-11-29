import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata={title:'Correspond AI — College communication, made clear',description:'A thoughtful workspace for professional emails and college communication.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
