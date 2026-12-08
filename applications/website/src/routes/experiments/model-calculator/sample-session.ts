/**
 * A small Claude Code session for "Load the sample": a streamed response, a request that used an
 * advisor model, and the cost Claude Code recorded for itself. The text is synthetic.
 */
const sampleSessionRecords: readonly object[] = [
  {
    type: 'queue-operation',
    sessionId: '00000000-0000-4000-8000-000000000001',
    operation: 'enqueue',
  },
  {
    type: 'user',
    sessionId: '00000000-0000-4000-8000-000000000001',
    message: { role: 'user', content: 'Fixture prompt.' },
  },
  {
    type: 'assistant',
    sessionId: '00000000-0000-4000-8000-000000000001',
    requestId: 'req_fixture_1',
    message: {
      id: 'msg_fixture_1',
      model: 'claude-sonnet-5-5',
      role: 'assistant',
      content: [{ type: 'text', text: 'Fixture response.' }],
      usage: {
        input_tokens: 3,
        output_tokens: 12,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 20000,
        cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 20000 },
      },
    },
  },
  {
    type: 'assistant',
    sessionId: '00000000-0000-4000-8000-000000000001',
    requestId: 'req_fixture_1',
    message: {
      id: 'msg_fixture_1',
      model: 'claude-sonnet-5-5',
      role: 'assistant',
      content: [{ type: 'text', text: 'Fixture response.' }],
      usage: {
        input_tokens: 3,
        output_tokens: 480,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 20000,
        cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 20000 },
      },
    },
  },
  {
    type: 'assistant',
    sessionId: '00000000-0000-4000-8000-000000000001',
    requestId: 'req_fixture_2',
    advisorModel: 'claude-fable-5-1',
    message: {
      id: 'msg_fixture_2',
      model: 'claude-sonnet-5-5',
      role: 'assistant',
      content: [{ type: 'text', text: 'Fixture response.' }],
      usage: {
        input_tokens: 2,
        output_tokens: 900,
        cache_read_input_tokens: 20000,
        cache_creation_input_tokens: 1500,
        cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1500 },
        iterations: [
          {
            input_tokens: 1,
            output_tokens: 400,
            cache_read_input_tokens: 10000,
            cache_creation_input_tokens: 700,
            cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 700 },
            type: 'message',
          },
          {
            input_tokens: 30000,
            output_tokens: 700,
            cache_read_input_tokens: 0,
            cache_creation_input_tokens: 0,
            cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 },
            type: 'advisor_message',
          },
          {
            input_tokens: 1,
            output_tokens: 500,
            cache_read_input_tokens: 10000,
            cache_creation_input_tokens: 800,
            cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 800 },
            type: 'message',
          },
        ],
      },
    },
  },
  { type: 'cost-state', sessionId: '00000000-0000-4000-8000-000000000001', totalCostUSD: 0.45 },
];

export const sampleSessionText = `${sampleSessionRecords.map((record) => JSON.stringify(record)).join('\n')}\n`;
