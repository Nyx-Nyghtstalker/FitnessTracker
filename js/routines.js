// Stretch routines from the fitness plan (v0.1.1).
// Each move is { name, seconds, sides?, cue?, note? }.
// `sides` runs the move once per side: true ("Left side") or a word ('leg', 'hand').
// Count-based moves (reps) are timed with the rep count in the cue.
// A routine `note` stays on screen for the whole routine.

export const ROUTINES = [
  {
    id: 'daily',
    name: 'Daily stretch',
    blurb: 'Back, hips and legs.',
    note: 'Stretch to mild tension, never pain. No bouncing.',
    moves: [
      { name: 'Cat-cow', seconds: 60, cue: '10 slow reps.' },
      { name: "Child's pose", seconds: 45 },
      { name: 'Knees to chest', seconds: 45 },
      { name: 'Lying hamstring stretch', seconds: 45, sides: 'leg', cue: 'Towel round your foot.' },
      { name: 'Kneeling hip flexor stretch', seconds: 45, sides: true },
      { name: 'Side-lying quad stretch', seconds: 45, sides: 'leg' },
      { name: 'Figure-4 glute stretch', seconds: 45, sides: true },
      { name: 'Calf stretch on a wall', seconds: 45, sides: 'leg' },
      // "8 slow reps each side (about 60 sec)": read as 60 s in total, 30 s per side.
      { name: 'Open book', seconds: 30, sides: true, cue: '8 slow reps.' },
    ],
  },
  {
    id: 'post-ride',
    name: 'Post-ride stretch',
    blurb: 'Standing, beside the motorcycle.',
    transition: 3,
    moves: [
      // "3 reps" has no time in the plan: 15 s allowed.
      { name: 'Back extension', seconds: 15, cue: 'Hands on lower back. 3 reps.' },
      { name: 'Chest opener', seconds: 15, cue: 'Hands clasped behind your back.' },
      { name: 'Chin tucks, then ear to shoulder', seconds: 15, cue: 'Chin tucks x5, then ear to each shoulder.' },
      { name: 'Side reach', seconds: 15, sides: true, cue: 'One hand on the seat.' },
      { name: 'Standing twist', seconds: 15, sides: true, cue: 'Hands on the seat.' },
      { name: 'Hip flexor short lunge', seconds: 15, sides: true },
      { name: 'Hamstring hinge', seconds: 15, sides: true, cue: 'Heel on a curb or footpeg.' },
      { name: 'Wrist and forearm stretch', seconds: 20, sides: 'hand', cue: 'Palm up, then palm down.' },
    ],
  },
];

export function findRoutine(id) {
  return ROUTINES.find((r) => r.id === id) || null;
}
