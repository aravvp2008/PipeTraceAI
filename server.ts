import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('GEMINI_API_KEY is not configured')) {
    return { status: 500, message: msg };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a few seconds and try again.',
    };
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand')) {
    return {
      status: 503,
      message: 'The explanation service is temporarily busy. Please click Retry in a few seconds.',
    };
  }
  return {
    status: 500,
    message: msg || 'Failed to generate firmware explanation from Gemini.',
  };
}

async function withBackoffRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, 900 * attempt));
    }
  }
}

interface LineExplanation {
  lineNumber: number;
  section: string;
  explanation: string;
}

const firmwareExplainCache = new Map<
  string,
  { overview: string; lines: LineExplanation[] }
>();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.post('/api/firmware/explain', async (req: Request, res: Response) => {
    try {
      const code: string = typeof req.body?.code === 'string' ? req.body.code : '';
      if (!code.trim() || code.length > 25000) {
        res.status(400).json({ error: 'Valid firmware source code is required.' });
        return;
      }

      const rawLines: string[] = code.split('\n');
      const numberedLines = rawLines
        .map((line: string, index: number) => `${index + 1}: ${line}`)
        .filter((_: string, index: number) => rawLines[index].trim().length > 0)
        .join('\n');

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Explain every single non-empty line in the following ESP32 Arduino firmware sketch (sketch.ino) for the PipeTrace AI water pipeline leak and blockage monitor.\n\nNumbered source lines:\n${numberedLines}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are an embedded systems tutor explaining an ESP32 Arduino sketch (sketch.ino) line by line to an engineering student. Be concise, crystal clear, and accurate. Include an entry for every single non-empty line number provided. Explain hardware pins, 12-bit ADC scaling (4095.0), I2C LCD calls, millis() non-blocking timing, piezo buzzer cadence, and hydraulic classification thresholds in plain English.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overview: {
                type: Type.STRING,
                description: 'A clear 2-sentence overview of what the firmware does as a whole.',
              },
              lines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    lineNumber: {
                      type: Type.INTEGER,
                      description: 'Exact 1-based line number from the numbered source input.',
                    },
                    section: {
                      type: Type.STRING,
                      description:
                        'Short category tag (e.g., Libraries, Pin Mapping, State Variables, Setup, Classifier, Alerts, Main Loop).',
                    },
                    explanation: {
                      type: Type.STRING,
                      description:
                        'Clear 1-2 sentence explanation of what this specific line does and why it is needed.',
                    },
                  },
                  required: ['lineNumber', 'section', 'explanation'],
                },
              },
            },
            required: ['overview', 'lines'],
          },
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson) as {
        overview?: string;
        lines?: LineExplanation[];
      };

      const explanationMap = new Map<number, LineExplanation>();
      for (const item of parsed.lines ?? []) {
        if (typeof item?.lineNumber === 'number' && typeof item?.explanation === 'string') {
          explanationMap.set(item.lineNumber, {
            lineNumber: item.lineNumber,
            section: item.section || 'Firmware',
            explanation: item.explanation.trim(),
          });
        }
      }

      const normalizedLines = Array.from(explanationMap.values()).sort(
        (a, b) => a.lineNumber - b.lineNumber,
      );

      res.json({
        overview:
          parsed.overview?.trim() ||
          'This ESP32 firmware samples five analog hydraulic sensors every 500 ms, classifies leaks or blockages, and drives a 16x2 I2C LCD and piezo buzzer.',
        lines: normalizedLines,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/firmware/explain-stream', async (req: Request, res: Response) => {
    let headersSent = false;
    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const code: string = typeof req.body?.code === 'string' ? req.body.code : '';
      if (!code.trim() || code.length > 25000) {
        res.status(400).json({ error: 'Valid firmware source code is required.' });
        return;
      }

      const rawLines: string[] = code.split('\n');
      const nonEmptyEntries = rawLines
        .map((line: string, index: number) => ({
          lineNumber: index + 1,
          text: line,
        }))
        .filter((entry) => entry.text.trim().length > 0);

      const numberedNonEmpty = nonEmptyEntries
        .map((entry) => `${entry.lineNumber}: ${entry.text}`)
        .join('\n');

      const cacheKey = crypto.createHash('sha256').update(code).digest('hex');

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();
      headersSent = true;

      const cached = firmwareExplainCache.get(cacheKey);
      if (cached) {
        if (cached.overview) {
          sendEvent({ type: 'overview', overview: cached.overview });
        }
        for (const item of cached.lines) {
          sendEvent({
            type: 'line',
            lineNumber: item.lineNumber,
            section: item.section,
            explanation: item.explanation,
          });
        }
        sendEvent({ type: 'done', totalLines: cached.lines.length });
        if (!res.writableEnded) res.end();
        return;
      }

      const ai = getGeminiClient();
      const collectedLines = new Map<number, LineExplanation>();
      let overviewText = '';

      const emitParsedLine = (rawLine: string) => {
        const trimmed = rawLine.replace(/\r$/, '').trim();
        if (!trimmed) return;

        if (!overviewText && /^OVERVIEW\s*\|/i.test(trimmed)) {
          const overview = trimmed.replace(/^OVERVIEW\s*\|/i, '').trim();
          if (overview) {
            overviewText = overview;
            sendEvent({ type: 'overview', overview });
          }
          return;
        }

        if (/^LINE\s*\|/i.test(trimmed) || /^\d+\s*\|/.test(trimmed)) {
          const normalized = trimmed.replace(/^LINE\s*\|/i, '');
          const parts = normalized.split('|');
          const lineNumber = Number.parseInt(parts[0]?.trim() ?? '', 10);
          const section = parts[1]?.trim() || 'Firmware';
          const explanation = parts.slice(2).join('|').trim();
          if (
            Number.isFinite(lineNumber) &&
            lineNumber > 0 &&
            lineNumber <= rawLines.length &&
            explanation &&
            !collectedLines.has(lineNumber)
          ) {
            const item: LineExplanation = { lineNumber, section, explanation };
            collectedLines.set(lineNumber, item);
            sendEvent({
              type: 'line',
              lineNumber,
              section,
              explanation,
            });
          }
        }
      };

      const stream = await withBackoffRetry(() =>
        ai.models.generateContentStream({
          model: 'gemini-4-hydrogen',
          contents: `Explain every single non-empty line in sketch.ino continuously in ascending order:\n\n${numberedNonEmpty}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: [
              'You are an embedded systems tutor explaining sketch.ino continuously line by line.',
              'Output plain lines only — NO markdown fences, NO bullet lists, NO extra prose.',
              'Line 1 of output: OVERVIEW|<2-sentence plain-English summary of the entire sketch>',
              'Then output one line for EVERY non-empty line number provided, in strict ascending order, including comments and closing braces }:',
              'LINE|<lineNumber>|<Short Section Tag>|<Crisp 1-sentence plain-English explanation under 18 words>',
              'Never skip any non-empty line number and never use newline characters inside one LINE| entry.',
            ].join('\n'),
          },
        }),
      );

      let buffer = '';
      for await (const chunk of stream) {
        if (clientClosed) break;
        buffer += chunk.text ?? '';

        let nlIdx = buffer.indexOf('\n');
        while (nlIdx !== -1) {
          const line = buffer.slice(0, nlIdx);
          buffer = buffer.slice(nlIdx + 1);
          emitParsedLine(line);
          nlIdx = buffer.indexOf('\n');
        }
      }

      if (!clientClosed && buffer.trim()) {
        emitParsedLine(buffer);
      }

      // Single compact catch-up pass only if any lines were skipped
      const missedLines = nonEmptyEntries.filter((e) => !collectedLines.has(e.lineNumber));
      if (!clientClosed && missedLines.length > 0) {
        const missedBlock = missedLines.map((b) => `${b.lineNumber}: ${b.text}`).join('\n');
        const catchup = await withBackoffRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Provide concise 1-sentence explanations for ONLY these lines from the ESP32 PipeTrace AI sketch:\n${missedBlock}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    lineNumber: { type: Type.INTEGER },
                    section: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['lineNumber', 'section', 'explanation'],
                },
              },
            },
          }),
        );

        const parsedCatchup = JSON.parse((catchup.text ?? '[]').trim()) as LineExplanation[];
        for (const item of parsedCatchup) {
          if (
            typeof item?.lineNumber === 'number' &&
            typeof item?.explanation === 'string' &&
            item.explanation.trim() &&
            !collectedLines.has(item.lineNumber)
          ) {
            const cleanItem: LineExplanation = {
              lineNumber: item.lineNumber,
              section: item.section || 'Firmware',
              explanation: item.explanation.trim(),
            };
            collectedLines.set(item.lineNumber, cleanItem);
            sendEvent({
              type: 'line',
              lineNumber: cleanItem.lineNumber,
              section: cleanItem.section,
              explanation: cleanItem.explanation,
            });
          }
        }
      }

      if (!clientClosed && collectedLines.size === nonEmptyEntries.length) {
        const sortedLines = Array.from(collectedLines.values()).sort(
          (a, b) => a.lineNumber - b.lineNumber,
        );
        firmwareExplainCache.set(cacheKey, {
          overview: overviewText,
          lines: sortedLines,
        });
      }

      sendEvent({ type: 'done', totalLines: collectedLines.size });
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      if (!headersSent) {
        res.status(status).json({ error: message });
      } else {
        sendEvent({ type: 'error', error: message });
        if (!res.writableEnded) {
          res.end();
        }
      }
    }
  });

  app.post('/api/firmware/ask', async (req: Request, res: Response) => {
    try {
      const code: string = typeof req.body?.code === 'string' ? req.body.code : '';
      const question: string = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const selectedLine =
        typeof req.body?.selectedLine === 'number' ? req.body.selectedLine : undefined;
      const selectedCode =
        typeof req.body?.selectedCode === 'string' ? req.body.selectedCode.trim() : undefined;
      const chatHistory = Array.isArray(req.body?.history)
        ? req.body.history
            .slice(-6)
            .map(
              (m: { role?: string; text?: string }) =>
                `${m.role === 'user' ? 'Student' : 'Bot'}: ${String(m.text ?? '').slice(0, 400)}`,
            )
            .join('\n')
        : '';

      if (!code.trim() || !question || question.length > 1000) {
        res.status(400).json({ error: 'Please enter a valid question (up to 1000 characters).' });
        return;
      }

      const numberedLines = code
        .split('\n')
        .map((line: string, idx: number) => `${idx + 1}: ${line}`)
        .join('\n');

      const focusContext = selectedLine
        ? `\nThe user currently has Line ${selectedLine} highlighted${selectedCode ? `: \`${selectedCode}\`` : ''}.`
        : '';

      const historyContext = chatHistory ? `\nRecent conversation:\n${chatHistory}\n` : '';

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Firmware sketch.ino (with line numbers):\n${numberedLines}${focusContext}${historyContext}\nUser question: ${question}`,
        config: {
          systemInstruction:
            'You are the PipeTrace AI Firmware Code Explainer Bot. Answer the user clearly and directly about the ESP32 sketch.ino firmware. Cite exact line numbers, GPIO pins, voltage/ADC math, or hydraulic thresholds when helpful. Keep answers concise (3-6 sentences) and easy to understand.',
        },
      });

      res.json({
        answer: (response.text ?? 'No explanation returned. Please try again.').trim(),
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PipeTrace AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PipeTrace AI server:', err);
  process.exit(1);
});
