// The workouts as data, taken from docs/FITNESS-PLAN.md ("Workouts", "Making it
// stick", "Progressions", "Skills roadmap", "Knee care", "Using a weighted
// vest"). No logic here; js/workouts.js builds sessions from it.


// Progression ladders ("Progressions" table). Index = level.
// `start` is the level a new user begins at (the variation the plan names for week 1).
export const LADDERS = {
  push: { name: 'Push-up', start: 0, steps: ['Wall or counter push-up', 'Knee push-up', 'Full push-up', 'Push-up, feet on a chair', 'Archer push-up'] },
  squat: { name: 'Squat', start: 0, steps: ['Squat to a chair', 'Bodyweight squat', 'Split squat', 'Bulgarian split squat (back foot on couch)'] },
  row: { name: 'Row', start: 1, steps: ['Towel row, body upright', 'Table row, knees bent', 'Table row, legs straight', 'Table row, feet raised on a chair'] },
  lunge: { name: 'Lunge', start: 1, steps: ['Static lunge holding a chair', 'Reverse lunge', 'Walking lunge', 'Lunge with a backpack'] },
  dip: { name: 'Dip', start: 0, steps: ['Chair dip, knees bent', 'Chair dip, legs straight', 'Dip, feet on another chair', 'Dip, pause at the bottom'] },
  plank: { name: 'Plank', start: 1, steps: ['Knee plank', 'Full plank', 'Plank with shoulder taps', 'Long-lever plank, elbows ahead'] },
  // Workout B's "Pike push-ups or incline push-ups": incline first (week 1 uses it), then pike.
  pike: { name: 'Shoulder push-up', start: 0, steps: ['Incline push-up (hands on a counter or couch)', 'Pike push-up'] },
};

// L-sit steps ("Skill work: the L-sit"). Move up when you can hold 3 sets of 20 s
// (the support hold works up to 3 x 30 s first).
export const LSIT = {
  name: 'L-sit',
  start: 0,
  steps: ['Support hold', 'Foot-supported L-sit', 'Tuck sit', 'One-leg L-sit', 'Full L-sit'],
  cues: [
    'Arms locked, shoulders pushed down away from your ears, feet on the floor.',
    'Lift your hips off, heels stay on the floor.',
    'Knees pulled to your chest, feet off the floor.',
    'One leg straight out, the other tucked; alternate sides.',
    'Both legs straight out in front.',
  ],
  ranges: [[10, 30], [10, 20], [10, 20], [10, 20], [5, 15]],
  moveUpAt: [30, 20, 20, 20, null],
};

// Exercises. unit: 'reps' | 'secs' | 'steps'. lo/hi: the plan's range (null = no range).
// sets: fixed set count (otherwise the ramp-up decides). movement: ladder key.
// leg: leg work (knee rule applies). weight: added weight makes sense ('vest' or 'backpack').
// heavy: push-ups, rows and squats go to 4 sets after 6 weeks.
export const EXERCISES = {
  push: { name: 'Push-ups', movement: 'push', unit: 'reps', lo: 8, hi: 15, heavy: true, weight: 'vest', note: 'Chest, shoulders, triceps. Stop with 1–2 good reps left.' },
  squat: { name: 'Squats', movement: 'squat', unit: 'reps', lo: 12, hi: 20, heavy: true, leg: true, weight: 'vest', note: '3 seconds down; only as deep as feels okay on the knees.' },
  row: { name: 'Rows', movement: 'row', unit: 'reps', lo: 8, hi: 15, heavy: true, weight: 'vest', note: 'Lie under a sturdy table, pull your chest to the edge. (Towel row: towel around a closed door\u2019s handle, lean back and pull.)' },
  negatives: { name: 'Pull-up negatives', unit: 'reps', lo: 3, hi: 5, heavy: true, bar: true, note: 'Jump up, lower over 3–5 seconds. (Replaces table rows in Workout A once the bar is up.)' },
  bridge: { name: 'Glute bridges', unit: 'reps', lo: 12, hi: 20, weight: 'vest', note: 'Squeeze at the top for 2 seconds. Add a mini loop band above the knees once it feels easy.' },
  plank: { name: 'Plank', movement: 'plank', unit: 'secs', lo: 20, hi: 45, note: 'Tight belly and glutes, straight line.' },
  wallsit: { name: 'Wall sit', unit: 'secs', lo: 30, hi: 45, sets: 3, leg: true, note: 'Comfortable depth. Holds like this often ease knee tendon pain.' },
  pike: { name: 'Pike or incline push-ups', movement: 'pike', unit: 'reps', lo: 6, hi: 12, note: 'Shoulders.' },
  lunge: { name: 'Reverse lunges', movement: 'lunge', unit: 'reps', lo: 8, hi: 12, perSide: true, leg: true, weight: 'vest', note: 'Hold a chair, short steps, shallow range.' },
  dip: { name: 'Chair dips', movement: 'dip', unit: 'reps', lo: 6, hi: 12, weight: 'vest', note: 'Bend elbows to about 90 degrees.' },
  deadbug: { name: 'Dead bugs', unit: 'reps', lo: 8, hi: 8, perSide: true, note: 'Lower back stays on the floor.' },
  superman: { name: 'Superman holds', unit: 'secs', lo: 20, hi: 20, note: 'Lower back and upper back.' },
  legraise: { name: 'Lying leg raises', unit: 'reps', lo: 10, hi: 10, sets: 3, note: 'Helps the L-sit along.' },
  // Arms and abs finisher (from week 5), 2 sets each
  diamond: { name: 'Close-grip (diamond) push-ups', unit: 'reps', lo: 6, hi: 12, sets: 2, note: 'Triceps; on a counter or your knees at first.' },
  curls: { name: 'Backpack curls', unit: 'reps', lo: 10, hi: 15, sets: 2, weight: 'backpack', note: 'Biceps; load a backpack with books, curl it by the top handle.' },
  revcrunch: { name: 'Reverse crunches', unit: 'reps', lo: 10, hi: 15, sets: 2, note: 'Lower abs; curl hips off the floor slowly, no swinging.' },
  chinneg: { name: 'Chin-up negatives', unit: 'reps', lo: 3, hi: 5, sets: 2, bar: true, note: 'Palms facing you. Biceps.' },
  sideplank: { name: 'Side plank', unit: 'secs', lo: 20, hi: 40, sets: 2, perSide: true, note: 'Obliques; knees down at first.' },
  hollowfin: { name: 'Hollow hold', unit: 'secs', lo: 15, hi: 30, sets: 2, note: 'Lower back pressed to the floor.' },
  // Carry strength (Workout B from week 5, in place of superman holds)
  rdl: { name: 'Backpack Romanian deadlift', unit: 'reps', lo: 10, hi: 12, sets: 3, weight: 'backpack', note: 'Hinge forward with a flat back, bag in both hands. The main lifting pattern.' },
  birddog: { name: 'Bird dog', unit: 'reps', lo: 8, hi: 8, sets: 3, perSide: true, note: 'Lower-back stability without strain.' },
  bearhug: { name: 'Bear-hug carry', unit: 'steps', lo: 30, hi: 40, sets: 3, weight: 'backpack', note: 'Hug a loaded backpack or duffel to your chest. Flat back.' },
  suitcase: { name: 'Suitcase carry', unit: 'steps', lo: 30, hi: 30, sets: 2, perSide: true, weight: 'backpack', note: 'Heavy bag in one hand. Don\u2019t lean or twist.' },
  // Skills block (week 9 on), 3 short sets each
  lsit: { name: 'L-sit', unit: 'secs', sets: 3, skill: true, note: 'Two sturdy chairs, stacked books or push-up handles.' },
  hollow: { name: 'Hollow body hold', unit: 'secs', lo: 15, hi: 30, sets: 3, skill: true, note: 'Lower back pressed down, arms and legs long.' },
  hang: { name: 'Dead hang', unit: 'secs', sets: 3, skill: true, bar: true, note: 'Relaxed grip, shoulders gently engaged.' },
  skillneg: { name: 'Slow pull-up negatives', unit: 'reps', sets: 3, skill: true, bar: true, note: 'Jump up, lower over 3–5 seconds.' },
  pikehold: { name: 'Pike hold, feet on a chair', unit: 'secs', sets: 3, skill: true, note: 'Hips over hands, arms straight.' },
  pullups: { name: 'Pull-ups', unit: 'reps', sets: 3, skill: true, bar: true, weight: 'vest', note: 'Full hang to chin over the bar.' },
  crow: { name: 'Crow pose', unit: 'secs', sets: 3, skill: true, note: 'Knees on the backs of the arms, lean forward slowly.' },
  wallhs: { name: 'Chest-to-wall handstand', unit: 'secs', sets: 3, skill: true, note: 'Face the wall. Bail out by turning sideways and stepping down.' },
  forearmwall: { name: 'Forearm stand at the wall', unit: 'secs', sets: 3, skill: true, note: 'From a forearm plank, walk the feet in, then up to the wall.' },
  handstand: { name: 'Freestanding handstand kick-ups', unit: 'secs', sets: 3, skill: true, note: 'A few seconds at a time. Carpet or mat, clear space around you.' },
  forearmfree: { name: 'Forearm stand away from the wall', unit: 'secs', sets: 3, skill: true, note: 'Clear space; cartwheel out to bail.' },
  tucklever: { name: 'Tuck front lever', unit: 'secs', sets: 3, skill: true, bar: true, note: 'Knees tucked, body level under the bar.' },
  hspu: { name: 'Handstand push-up progressions', unit: 'reps', sets: 3, skill: true, note: 'Against the wall first.' },
  muscleup: { name: 'Muscle-up practice', unit: 'reps', sets: 3, skill: true, bar: true, note: 'Explosive pull, then press over the bar.' },
  lever: { name: 'Straddle or advanced tuck front lever', unit: 'secs', sets: 3, skill: true, bar: true, note: 'Hold the line you can keep.' },
  vsit: { name: 'V-sit', unit: 'secs', sets: 3, skill: true, note: 'From the L-sit, lift the legs higher.' },
};

export const WARMUP = [
  '2 min on the walking pad or marching in place',
  '10 arm circles each way',
  '10 bodyweight squats (to a chair is fine)',
  '10 hip hinges',
  '5 slow push-ups against a wall or counter',
];
export const WARMUP_NOTE = 'Knees: 3–5 minutes on the walking pad before any leg work warms them up.';

export const SKILL_PREP = [
  'On hands and knees, rock gently forward and back over your palms, 10 times',
  'Same with the backs of your hands down, 10 times',
  '10 arm circles',
  '10 scapula push-ups (arms straight, squeeze and spread the shoulder blades)',
];
export const SKILL_PREP_NOTE = 'Handstand work loads the wrists, so never skip this. About 3 minutes.';

// Workout lists. Main exercises follow the ramp-up for sets (except fixed ones).
export const WORKOUTS = {
  A: { name: 'Workout A', main: ['push', 'squat', 'row', 'bridge', 'plank', 'wallsit'], finisher: ['diamond', 'curls', 'revcrunch'] },
  B: { name: 'Workout B', main: ['pike', 'lunge', 'row', 'dip', 'deadbug', 'superman', 'wallsit'], finisher: ['chinneg', 'sideplank', 'hollowfin'], carry: ['rdl', 'birddog', 'bearhug', 'suitcase'] },
};

// Skills roadmap. Each phase lists what goes in the skills block and its "move on when" tests.
// A test is passed when it's marked; `ex`/`atLeast` let the app show the best so far next to it.
export const SKILL_PHASES = [
  {
    id: 1, name: 'Foundations', timing: 'Months 0–3',
    practise: 'Dead hangs on the pull-up bar; slow pull-up negatives; hollow body hold; support hold and tuck L-sit; pike hold with feet on a chair.',
    block: ['lsit', 'hollow', 'pikehold', 'hang', 'skillneg'],
    tests: [
      { id: 'hang30', label: '30-sec dead hang', ex: 'hang', atLeast: 30 },
      { id: 'neg5', label: '5 slow negatives', ex: 'skillneg', atLeast: 5 },
      { id: 'hollow30', label: '30-sec hollow hold', ex: 'hollow', atLeast: 30 },
    ],
  },
  {
    id: 2, name: 'Building blocks', timing: 'Months 3–6',
    practise: 'First pull-ups; crow pose; chest-to-wall handstand; forearm plank to wall-supported forearm stand; one-leg L-sit.',
    block: ['lsit', 'pullups', 'crow', 'wallhs', 'forearmwall', 'hang'],
    tests: [
      { id: 'pullups3', label: '3–5 pull-ups', ex: 'pullups', atLeast: 3 },
      { id: 'wallhs30', label: '30-sec chest-to-wall handstand', ex: 'wallhs', atLeast: 30 },
      { id: 'crow20', label: '20-sec crow', ex: 'crow', atLeast: 20 },
    ],
  },
  {
    id: 3, name: 'Real skills', timing: 'Months 6–12',
    practise: 'Full L-sit; freestanding handstand kick-ups (a few seconds at a time); forearm stand away from the wall; tuck front lever; pull-ups up to 8–10.',
    block: ['lsit', 'handstand', 'forearmfree', 'tucklever', 'pullups', 'hang'],
    tests: [
      { id: 'lsit10', label: '10-sec full L-sit', ex: 'lsit', level: 4, atLeast: 10 },
      { id: 'hand5', label: '5–10 sec freestanding handstand', ex: 'handstand', atLeast: 5 },
    ],
  },
  {
    id: 4, name: 'Advanced', timing: 'Month 12 on',
    practise: 'Handstand push-up progressions; muscle-up; straddle and advanced tuck front lever; V-sit.',
    block: ['lsit', 'hspu', 'muscleup', 'lever', 'vsit', 'hang'],
    tests: [],
  },
];

// Knee rule ("Knee care"): above 3/10 in a session, the next session suggests these.
// Suggestions only; nothing is ever blocked.
export const KNEE_LIMIT = 3;
export const KNEE_SWAPS = {
  squat: 'Squat to a chair, shallow range',
  lunge: 'Low step-ups (onto a low step)',
};
export const KNEE_NOTES = {
  wallsit: 'Keep it: wall sits often ease tendon pain. Shallower and shorter is fine.',
  bridge: 'Knee-friendly: keep going.',
};

// "Using a weighted vest": when each kind of exercise gets added weight.
export const VEST_NOTES = {
  push: 'Vest: once you hit 15+ clean reps, start at 10 lb; add 5–10 lb only after a full easy week.',
  row: 'Vest: once you hit 15+ clean reps, start at 10 lb.',
  bridge: 'Vest: once you hit 15+ clean reps, start at 10 lb.',
  dip: 'Vest: once you hit 15+ clean reps, start at 10 lb.',
  pullups: 'Vest: once you have 5 clean pull-ups, start at 5–10 lb.',
  squat: 'Vest: from month 3, knees calm, start at 10–20 lb.',
  lunge: 'Vest: from month 3, knees calm, start at 10–20 lb.',
  bearhug: 'Wear the vest as extra load: start at 10–20 lb. Milestone 1: a 40–50 lb bag for 40 steps, flat back.',
  suitcase: 'Wear the vest as extra load: start at 10–20 lb.',
  rdl: 'Backpack with books. No lower-back soreness the next day is the sign it\u2019s right.',
  curls: 'Backpack with books.',
};
export const NO_VEST_NOTE = 'Never with the vest: running, jumping, sprints, handstand work.';
