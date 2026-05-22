import "./index.css";
import { Composition } from "remotion";
import { WWIAnimation } from './WWIAnimation';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="WWIAnimation"
        component={WWIAnimation}
        durationInFrames={600}
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};
