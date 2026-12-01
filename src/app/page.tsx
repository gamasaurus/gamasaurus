import Experience from '@/components/experience/Experience';
import { personalInfo } from '@/data/personal';
import { projects } from '@/data/projects';
import { experiences } from '@/data/experience';
import { skills } from '@/data/skills';

// The hero voxel bust is built from this portrait: its pixels colour the cubes (the photo itself isn't shown).
const PROFILE_PHOTO = '/profile/' + encodeURIComponent('ChatGPT Image Dec 29, 2025, 03_19_01 PM (1).png');

export default function Home() {
  return (
    <Experience
      personal={personalInfo}
      projects={projects}
      experiences={experiences}
      skills={skills}
      photoUrl={PROFILE_PHOTO}
    />
  );
}
