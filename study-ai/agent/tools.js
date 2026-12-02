// ============================================================
// TOOLS: things the AI can DO, not just say.
//
// Each tool has:
//   definition: tells Claude the tool's name, what it does, and what inputs it takes
//   run(input, ctx): your code that actually does it
//
// To add a new ability (for example "schedule_review"), add another
// entry to TOOLS below. Claude will start using it automatically.
// ============================================================
import { store } from '../store.js';
import { clampUnit } from './courses.js';

export const TOOLS = {
  get_progress: {
    definition: {
      name: 'get_progress',
      description: "Get the student's accuracy by unit, their most-missed terms, and how many flashcards they have.",
      input_schema: { type: 'object', properties: {} },
    },
    run: (_input, ctx) => store.getProgress(ctx.studentId, ctx.courseId, ctx.course),
  },

  add_flashcards: {
    definition: {
      name: 'add_flashcards',
      description: "Save flashcards to the student's deck. Each card needs a term, a clear 1-2 sentence definition (or a formula), and a unit number.",
      input_schema: {
        type: 'object',
        properties: {
          cards: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                definition: { type: 'string' },
                unit: { type: 'integer' },
              },
              required: ['term', 'definition', 'unit'],
            },
          },
        },
        required: ['cards'],
      },
    },
    run: async (input, ctx) => {
      const cards = (input.cards || []).map((c) => ({ ...c, unit: clampUnit(ctx.course, c.unit) }));
      const added = await store.addCards(ctx.studentId, ctx.courseId, cards);
      // "actions" are sent back to your app so it can update its screens.
      ctx.actions.push({ type: 'flashcards_added', cards: added });
      return { added: added.length, skippedDuplicates: (input.cards || []).length - added.length };
    },
  },

  search_flashcards: {
    definition: {
      name: 'search_flashcards',
      description: "Search the student's flashcard deck by keyword.",
      input_schema: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
    },
    run: async (input, ctx) => {
      const q = String(input.query || '').toLowerCase();
      return (await store.getCards(ctx.studentId, ctx.courseId))
        .filter((c) => `${c.term} ${c.definition}`.toLowerCase().includes(q))
        .slice(0, 15);
    },
  },
};

export const toolDefinitions = Object.values(TOOLS).map((t) => t.definition);

export async function runTool(name, input, ctx) {
  const tool = TOOLS[name];
  if (!tool) return { error: `Unknown tool ${name}` };
  try {
    return await tool.run(input || {}, ctx);
  } catch (err) {
    return { error: err.message };
  }
}

// ------------------------------------------------------------
// Output shapes. When we need data back in an exact format
// (flashcards, quiz questions, grades), we give Claude one of
// these as a tool and require it to "call" it. The tool's input
// is then perfectly structured data for your app.
// ------------------------------------------------------------
export const OUTPUT_SHAPES = {
  flashcards: {
    name: 'return_flashcards',
    description: 'Return the flashcards.',
    input_schema: {
      type: 'object',
      properties: {
        cards: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              term: { type: 'string' },
              definition: { type: 'string' },
              unit: { type: 'integer' },
            },
            required: ['term', 'definition', 'unit'],
          },
        },
      },
      required: ['cards'],
    },
  },

  quiz: {
    name: 'return_quiz',
    description: 'Return the quiz questions.',
    input_schema: {
      type: 'object',
      properties: {
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              stimulus: { type: 'string', description: 'Short source excerpt or description. Empty string if none.' },
              source: { type: 'string', description: 'Who/what and the year, e.g. "Thomas Paine, Common Sense, 1776". Empty if none.' },
              question: { type: 'string' },
              choices: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
              answerIndex: { type: 'integer', minimum: 0, maximum: 3 },
              explanation: { type: 'string' },
              unit: { type: 'integer' },
            },
            required: ['question', 'choices', 'answerIndex', 'explanation', 'unit'],
          },
        },
      },
      required: ['questions'],
    },
  },

  grade: {
    name: 'return_grade',
    description: 'Return the rubric score.',
    input_schema: {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          description: 'One entry per rubric row.',
          items: {
            type: 'object',
            properties: {
              row: { type: 'string', description: 'Rubric row name, e.g. "Thesis/Claim" or "Part A"' },
              points: { type: 'integer' },
              max: { type: 'integer' },
              reason: { type: 'string', description: "One sentence pointing to the student's own words." },
            },
            required: ['row', 'points', 'max', 'reason'],
          },
        },
        topFixes: { type: 'array', items: { type: 'string' }, description: 'The 2 most valuable improvements.' },
        exampleRewrite: { type: 'string', description: 'One improved sentence the student could use.' },
        encouragement: { type: 'string', description: 'One honest, encouraging sentence.' },
      },
      required: ['rows', 'topFixes', 'exampleRewrite', 'encouragement'],
    },
  },
};
