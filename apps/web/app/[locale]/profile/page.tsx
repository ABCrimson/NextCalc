import type { Metadata } from 'next';
import { ProfileClient } from './profile-client';

export const metadata: Metadata = {
  title: 'Profile',
  description: 'Your NextCalc profile — stats, achievements, and analytics.',
  robots: { index: false, follow: false },
};

export default function ProfilePage() {
  return (
    <div className="min-h-screen relative">
      <ProfileClient />
    </div>
  );
}
