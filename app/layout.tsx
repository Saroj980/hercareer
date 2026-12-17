import "./globals.css";
export const metadata = {
  title: "HerCareer AI",
  description: "A private job search and application workspace",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
