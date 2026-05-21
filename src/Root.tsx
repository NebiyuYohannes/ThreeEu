import { Composition } from 'remotion';
import { WWIAnimation } from './WWIAnimation';
import './index.css';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="WWIAnimation"
        component={WWIAnimation}
        durationInFrames={300}
        fps={60}
        width={1920}
        height={1080}
      />
    </>
  );
};
