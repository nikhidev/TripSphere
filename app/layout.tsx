import type { Metadata } from 'next';
import './styles.css';

export const metadata: Metadata = {
  title: 'TripSphere | Discover your next stay',
  description: 'Find and book exceptional stays across India.',
};

export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
