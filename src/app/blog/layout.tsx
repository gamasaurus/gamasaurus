import SmoothScroll from '@/components/providers/SmoothScroll';
import Navbar from '@/components/layout/Navbar';
import GrainOverlay from '@/components/layout/GrainOverlay';
import CustomCursor from '@/components/ui/CustomCursor';
import ScrollProgress from '@/components/ui/ScrollProgress';

// The blog keeps the original site chrome; the homepage uses the WebGL experience instead.
export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="legacy">
      <SmoothScroll>
        <ScrollProgress />
        <CustomCursor />
        <GrainOverlay />
        <Navbar />
        <main>{children}</main>
      </SmoothScroll>
    </div>
  );
}
