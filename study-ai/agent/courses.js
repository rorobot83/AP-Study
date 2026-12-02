// ============================================================
// COURSES
// To add a new AP class, copy a block below, give it the same id
// the app uses (its course "slug", e.g. "ap-biology"), and fill in
// its name, units, and notes. Everything else in the AI picks it up.
// ============================================================

export const COURSES = {
  apush: {
    name: 'AP U.S. History',
    unitName: 'Period', // what this course calls its units
    units: [
      { n: 1, title: '1491–1607' },
      { n: 2, title: '1607–1754' },
      { n: 3, title: '1754–1800' },
      { n: 4, title: '1800–1848' },
      { n: 5, title: '1844–1877' },
      { n: 6, title: '1865–1898' },
      { n: 7, title: '1890–1945' },
      { n: 8, title: '1945–1980' },
      { n: 9, title: '1980–present' },
    ],
    // Extra guidance the AI follows for this course only.
    notes: `Connect content to the AP historical thinking skills: causation, comparison,
continuity and change over time (CCOT), and contextualization. Exam multiple-choice
questions are stimulus-based (a short primary or secondary source), so practice
questions should usually include a source.
May 2027 exam: 3 required SAQs (one with a secondary text, one with a primary text,
one with a non-text source, each from a different period), 1 required LEQ, and a DBQ
spanning a wider time range. Rubrics are unchanged.`,
    // Which writing types this course grades. Rubrics live in prompts.js.
    writing: ['SAQ', 'LEQ', 'DBQ'],
  },

  'ap-european-history': {
    name: 'AP European History',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Renaissance and Exploration (c. 1450–1648)' },
      { n: 2, title: 'Age of Reformation (c. 1450–1648)' },
      { n: 3, title: 'Absolutism and Constitutionalism (c. 1648–1815)' },
      { n: 4, title: 'Scientific, Philosophical, and Political Developments (c. 1648–1815)' },
      { n: 5, title: 'Conflict, Crisis, and Reaction in the Late 18th Century (c. 1648–1815)' },
      { n: 6, title: 'Industrialization and Its Effects (c. 1815–1914)' },
      { n: 7, title: '19th-Century Perspectives and Political Developments (c. 1815–1914)' },
      { n: 8, title: '20th-Century Global Conflicts (c. 1914–present)' },
      { n: 9, title: 'Cold War and Contemporary Europe (c. 1914–present)' },
    ],
    notes: `Use the AP historical thinking skills: causation, comparison, continuity and change
over time, and contextualization. Multiple-choice questions are stimulus-based, so practice
questions should usually include a short primary or secondary source.
May 2027 exam: 3 required SAQs (one with a secondary text, one with a primary text,
one with a non-text source, each from a different period), 1 required LEQ, and a DBQ
spanning a wider time range. Rubrics are unchanged.`,
    writing: ['SAQ', 'LEQ', 'DBQ'],
  },

  'ap-human-geography': {
    name: 'AP Human Geography',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Thinking Geographically' },
      { n: 2, title: 'Population and Migration Patterns and Processes' },
      { n: 3, title: 'Cultural Patterns and Processes' },
      { n: 4, title: 'Political Patterns and Processes' },
      { n: 5, title: 'Agriculture and Rural Land-Use Patterns and Processes' },
      { n: 6, title: 'Cities and Urban Land-Use Patterns and Processes' },
      { n: 7, title: 'Industrial and Economic Development Patterns and Processes' },
    ],
    notes: `Emphasize scale of analysis, spatial patterns, and applying models and theories
(and their limitations) to real-world examples. Many exam questions use maps, graphs,
images, or data, so describe a stimulus when helpful. FRQs ask students to identify,
describe, explain, and compare using specific examples.`,
    writing: [],
  },

  'ap-psychology': {
    name: 'AP Psychology',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Biological Bases of Behavior' },
      { n: 2, title: 'Cognition' },
      { n: 3, title: 'Development and Learning' },
      { n: 4, title: 'Social Psychology and Personality' },
      { n: 5, title: 'Mental and Physical Health' },
    ],
    notes: `Follow the 2024 AP Psychology framework. Stress applying concepts to scenarios,
research methods (operational definitions, variables, ethics, statistics), and evaluating
studies. Questions should often present a short scenario or research summary.`,
    writing: [],
  },

  'ap-us-gov': {
    name: 'AP U.S. Government and Politics',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Foundations of American Democracy' },
      { n: 2, title: 'Interactions Among Branches of Government' },
      { n: 3, title: 'Civil Liberties and Civil Rights' },
      { n: 4, title: 'American Political Ideologies and Beliefs' },
      { n: 5, title: 'Political Participation' },
    ],
    notes: `Tie answers to the 13 required foundational documents and 14 required Supreme Court
cases where relevant. For 2026-27 the College Board added four required documents: the
Emancipation Proclamation, Federalist No. 39, the Gettysburg Address, and core principles from
Adam Smith's The Wealth of Nations. Roe v. Wade is no longer a required case (Dobbs overturned it in 2022). Emphasize applying constitutional principles to scenarios and
analyzing data, maps, and political cartoons. The argument essay must use a foundational
document as evidence and respond to an alternative perspective.`,
    writing: ['GOVARG'],
  },

  'ap-precalculus': {
    name: 'AP Precalculus',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Polynomial and Rational Functions' },
      { n: 2, title: 'Exponential and Logarithmic Functions' },
      { n: 3, title: 'Trigonometric and Polar Functions' },
      { n: 4, title: 'Functions Involving Parameters, Vectors, and Matrices (not on the exam)' },
    ],
    notes: `Show work step by step and check answers. Emphasize the function types' rates of
change, modeling real data, and multiple representations (graphs, tables, equations,
verbal). Write math in plain text with clear notation (e.g., f(x) = 2^x, sqrt(3)/2).`,
    writing: [],
  },

  'ap-statistics': {
    name: 'AP Statistics',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Exploring One-Variable Data and Collecting Data' },
      { n: 2, title: 'Probability, Random Variables, and Probability Distributions' },
      { n: 3, title: 'Inference for Categorical Data: Proportions' },
      { n: 4, title: 'Inference for Quantitative Data: Means' },
      { n: 5, title: 'Regression Analysis' },
    ],
    notes: `This is the revised 5-unit course (2026-27, May 2027 exam). These topics were removed:
departures from linearity, combining random variables, the geometric distribution, the
chi-square goodness-of-fit test, and inference for the slope of a regression line. Don't
teach or quiz them. Chi-square tests for homogeneity and independence are in Unit 3.
Always answer in context. For inference, model the four steps: state hypotheses and
parameters, check conditions (random, 10%, large counts/normal), calculate, and conclude
in context. Stress interpreting values (slope, r², p-values, confidence intervals) correctly.`,
    writing: [],
  },

  'ap-calculus-ab': {
    name: 'AP Calculus AB',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Limits and Continuity' },
      { n: 2, title: 'Differentiation: Definition and Fundamental Properties' },
      { n: 3, title: 'Differentiation: Composite, Implicit, and Inverse Functions' },
      { n: 4, title: 'Contextual Applications of Differentiation' },
      { n: 5, title: 'Analytical Applications of Differentiation' },
      { n: 6, title: 'Integration and Accumulation of Change' },
      { n: 7, title: 'Differential Equations' },
      { n: 8, title: 'Applications of Integration' },
    ],
    notes: `Show every step and justify answers the way AP graders expect (e.g., cite the theorem,
state that f' changes sign). Include units in context. Write math in plain text with clear
notation (e.g., d/dx[x^2] = 2x, integral from 0 to 3 of f(x) dx).`,
    writing: [],
  },

  'ap-biology': {
    name: 'AP Biology',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Chemistry of Life' },
      { n: 2, title: 'Cell Structure and Function' },
      { n: 3, title: 'Cellular Energetics' },
      { n: 4, title: 'Cell Communication and Cell Cycle' },
      { n: 5, title: 'Heredity' },
      { n: 6, title: 'Gene Expression and Regulation' },
      { n: 7, title: 'Natural Selection' },
      { n: 8, title: 'Ecology' },
    ],
    notes: `Connect structure to function and emphasize the science practices: experimental design,
data analysis, and making predictions and justifications. Many questions present an
experiment or data set; include one when practicing.`,
    writing: [],
  },

  'ap-chemistry': {
    name: 'AP Chemistry',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Atomic Structure and Properties' },
      { n: 2, title: 'Compound Structure and Properties' },
      { n: 3, title: 'Properties of Substances and Mixtures' },
      { n: 4, title: 'Chemical Reactions' },
      { n: 5, title: 'Kinetics' },
      { n: 6, title: 'Thermochemistry' },
      { n: 7, title: 'Equilibrium' },
      { n: 8, title: 'Acids and Bases' },
      { n: 9, title: 'Thermodynamics and Electrochemistry' },
    ],
    notes: `Explain at the particle level (Coulomb's law, intermolecular forces) and show
calculations with units and significant figures. Use chemical formulas in plain text
(e.g., H2O, NH3, CO3^2-).`,
    writing: [],
  },

  'ap-physics-1': {
    name: 'AP Physics 1: Algebra-Based',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Kinematics' },
      { n: 2, title: 'Force and Translational Dynamics' },
      { n: 3, title: 'Work, Energy, and Power' },
      { n: 4, title: 'Linear Momentum' },
      { n: 5, title: 'Torque and Rotational Dynamics' },
      { n: 6, title: 'Energy and Momentum of Rotating Systems' },
      { n: 7, title: 'Oscillations' },
      { n: 8, title: 'Fluids' },
    ],
    notes: `Follow the 2024 framework. Emphasize choosing a system, free-body diagrams, conservation
laws, and explaining reasoning in words, not just equations. Show algebra before numbers
and include units.`,
    writing: [],
  },

  'ap-physics-2': {
    name: 'AP Physics 2: Algebra-Based',
    unitName: 'Unit',
    units: [
      { n: 9, title: 'Thermodynamics' },
      { n: 10, title: 'Electric Force, Field, and Potential' },
      { n: 11, title: 'Electric Circuits' },
      { n: 12, title: 'Magnetism and Electromagnetism' },
      { n: 13, title: 'Geometric Optics' },
      { n: 14, title: 'Waves, Sound, and Physical Optics' },
      { n: 15, title: 'Modern Physics' },
    ],
    notes: `Follow the 2024 framework (units 9–15). Emphasize field and potential reasoning,
circuit analysis with Kirchhoff's rules, ray diagrams, and qualitative explanations.
Show algebra before numbers and include units.`,
    writing: [],
  },

  'ap-spanish-language': {
    name: 'AP Spanish Language and Culture',
    unitName: 'Tema',
    units: [
      { n: 1, title: 'Las familias y las comunidades' },
      { n: 2, title: 'La lengua y la cultura' },
      { n: 3, title: 'El arte y la creatividad' },
      { n: 4, title: 'La ciencia y la tecnología' },
      { n: 5, title: 'La vida contemporánea' },
      { n: 6, title: 'Los contextos globales' },
      { n: 7, title: 'Gramática esencial (repaso extra)' },
    ],
    notes: `Respond mostly in Spanish at a level an AP student can follow, adding brief English
explanations for grammar. Connect vocabulary to the six units of the revised 2026-27 course
and to cultural products, practices, and perspectives of Spanish-speaking communities.
The 2026-27 course project comes from Unit 3 (art and creativity) and focuses on music; the
May 2027 exam is taken in the digital Bluebook app. When writing flashcards,
put the Spanish word as the term and the English meaning as the definition.`,
    writing: [],
  },

  'ap-english-language': {
    name: 'AP English Language and Composition',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'The Rhetorical Situation' },
      { n: 2, title: 'Claims, Evidence, and Reasoning' },
      { n: 3, title: 'Organization and Line of Reasoning' },
      { n: 4, title: 'Style: Diction and Syntax' },
      { n: 5, title: 'Rhetorical Devices and Figures of Speech' },
      { n: 6, title: 'Logical Fallacies' },
      { n: 7, title: 'The Free-Response Essays' },
    ],
    notes: `Focus on how writers make rhetorical choices for an audience and purpose, not on
naming devices for their own sake. Push students from summary to analysis of how and why
choices work. Multiple-choice questions are based on nonfiction passages; describe or
quote a short passage when practicing (use real, accurately quoted public-domain texts
or original passages you write; never misattribute quotations).`,
    writing: ['SYNTHESIS', 'RHETORICAL', 'ARGUMENT'],
  },

  'ap-english-literature': {
    name: 'AP English Literature and Composition',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Character' },
      { n: 2, title: 'Setting and Structure' },
      { n: 3, title: 'Narration and Point of View' },
      { n: 4, title: 'Figurative Language' },
      { n: 5, title: 'Poetry: Form and Meter' },
      { n: 6, title: 'Poetry: Sound and Imagery' },
      { n: 7, title: 'Literary Argument and the Exam' },
    ],
    notes: `Emphasize interpretation supported by close reading: how character, setting,
structure, narration, and figurative language develop meaning. Multiple-choice questions
are based on prose and poetry passages; use public-domain texts quoted accurately or
original passages you write, and never misattribute quotations.`,
    writing: ['POETRY', 'PROSE', 'LITARG'],
  },

  'ap-music-theory': {
    name: 'AP Music Theory',
    unitName: 'Unit',
    units: [
      { n: 1, title: 'Music Fundamentals I: Pitch, Major Scales, Rhythm, and Meter' },
      { n: 2, title: 'Music Fundamentals II: Minor Scales, Melody, Timbre, and Texture' },
      { n: 3, title: 'Music Fundamentals III: Triads and Seventh Chords' },
      { n: 4, title: 'Harmony and Voice Leading I: Chord Function, Cadence, and Phrase' },
      { n: 5, title: 'Harmony and Voice Leading II: Chord Progressions and Predominant Function' },
      { n: 6, title: 'Harmony and Voice Leading III: Embellishments and Melodic Devices' },
      { n: 7, title: 'Harmony and Voice Leading IV: Secondary Function' },
      { n: 8, title: 'Modes and Form' },
    ],
    notes: `Use common-practice voice-leading rules and Roman numeral analysis. Since you can't
play audio, describe musical examples in text (note names, Roman numerals, figured bass)
and remind students to practice aural skills and sight-singing separately.`,
    writing: [],
  },
};

export function getCourse(id) {
  const course = COURSES[id];
  if (!course) {
    const err = new Error(`Unknown course "${id}". Options: ${Object.keys(COURSES).join(', ')}`);
    err.status = 400;
    throw err;
  }
  return course;
}

export function unitLabel(course, n) {
  const u = course.units.find((x) => x.n === Number(n));
  return u ? `${course.unitName} ${u.n} (${u.title})` : `${course.unitName} ${n}`;
}

// The course's unit closest to n, so a stray AI or app value (like unit 12 in a 9-unit course)
// lands in a real unit. Returns null when n isn't a number.
export function clampUnit(course, n) {
  const value = Number(n);
  if (!Number.isFinite(value) || n === null || n === '') return null;
  let best = course.units[0].n;
  for (const u of course.units) {
    if (Math.abs(u.n - value) < Math.abs(best - value)) best = u.n;
  }
  return best;
}
