import { LessonConfig } from '../types';

export const STUDENT_AVATAR_URL =
  '/src/assets/images/student_avatar_curious_1798364674520.jpg';
export const PHOTOSYNTHESIS_HERO_URL =
  '/src/assets/images/lesson_hero_photosynthesis_1798364674654.jpg';

export const SAMPLE_LESSONS: LessonConfig[] = [
  {
    id: 'photosynthesis-8',
    studentClass: '8',
    subject: 'Science',
    topic: 'Photosynthesis',
    language: 'English',
    lessonText: `Photosynthesis is the process by which green plants make their own food using sunlight, carbon dioxide, and water. This process takes place mainly inside the leaves, in tiny structures called chloroplasts.

Chloroplasts contain a green pigment called chlorophyll. Chlorophyll absorbs light energy from the sun. Roots absorb water from the soil and carry it upward to the leaves through thin tubes called xylem vessels. Leaves take in carbon dioxide gas from the air through tiny pores called stomata on the underside of the leaf.

Inside the leaf, sunlight energy drives a chemical reaction that combines carbon dioxide and water to produce glucose (a simple sugar) and oxygen. The word equation for photosynthesis is:
Carbon dioxide + Water + Sunlight (in the presence of chlorophyll) -> Glucose + Oxygen.

Plants use glucose for energy to grow and repair themselves. Extra glucose is stored in the plant as starch. Oxygen is released back into the air through the stomata, which humans and animals breathe in to survive. Photosynthesis also slows down or stops at night because there is no sunlight.`,
  },
  {
    id: 'water-cycle-6',
    studentClass: '6',
    subject: 'Geography',
    topic: 'The Water Cycle',
    language: 'English',
    lessonText: `The water cycle describes how water moves continuously between Earth's surface and the atmosphere. It has four main stages: evaporation, condensation, precipitation, and collection.

First, heat from the sun warms water in oceans, rivers, and lakes, turning liquid water into water vapour. This process is called evaporation. As the warm water vapour rises into the sky, it cools down and turns back into tiny liquid droplets to form clouds. This is called condensation.

When the water droplets in clouds become too heavy to stay floating, they fall back to Earth as rain, snow, or hail. This stage is precipitation. Finally, the fallen water flows into rivers, lakes, oceans, or soaks into the ground as groundwater. This stage is called collection, and the cycle begins all over again.`,
  },
  {
    id: 'newtons-laws-9',
    studentClass: '9',
    subject: 'Physics',
    topic: "Newton's First Law",
    language: 'English',
    lessonText: `Newton's First Law of Motion is also known as the law of inertia. It states that an object at rest stays at rest, and an object in motion keeps moving at the same speed and in the same straight-line direction, unless acted upon by an unbalanced external force.

Inertia is the natural tendency of an object to resist any change in its state of rest or motion. The more mass an object has, the greater its inertia. For example, a heavy truck is much harder to start pushing or bring to a stop than an empty bicycle.

On Earth, moving objects eventually stop because of unbalanced forces such as friction from the ground and air resistance. When a bus suddenly brakes, passengers lean forward because their bodies tend to keep moving forward due to inertia.`,
  },
  {
    id: 'fractions-5',
    studentClass: '5',
    subject: 'Mathematics',
    topic: 'Equivalent Fractions',
    language: 'English',
    lessonText: `Equivalent fractions are different fractions that represent the exact same value or part of a whole. For example, 1/2, 2/4, and 3/6 are all equivalent fractions because each one describes half of a whole.

You can make an equivalent fraction by multiplying both the numerator (top number) and the denominator (bottom number) by the same non-zero whole number. For example, multiplying the top and bottom of 1/3 by 2 gives 2/6.

You can also simplify a fraction to an equivalent smaller-number form by dividing both the numerator and denominator by the same common factor. A fraction is in simplest form when the only whole number that divides evenly into both the numerator and denominator is 1.`,
  },
];

export const DEFAULT_LESSON: LessonConfig = SAMPLE_LESSONS[0];
