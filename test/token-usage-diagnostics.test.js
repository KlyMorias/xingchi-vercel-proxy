const test = require('node:test');
const assert = require('node:assert/strict');
const { actualTokens } = require('../lib/token-usage');

test('invalid usage reports a bounded reason without echoing provider fields or values', () => {
  const valid = { input_tokens: 7, output_tokens: 3 };
  const privateValue = 'provider-private-value';
  const cases = [
    [undefined, 'usage_missing'],
    [null, 'usage_missing'],
    [[], 'usage_invalid_type'],
    [privateValue, 'usage_invalid_type'],
    [{ output_tokens: 3 }, 'input_tokens_invalid'],
    [{ ...valid, input_tokens: -1 }, 'input_tokens_invalid'],
    [{ ...valid, output_tokens: 2.5 }, 'output_tokens_invalid'],
    [{ ...valid, input_tokens: Number.MAX_SAFE_INTEGER }, 'token_sum_overflow'],
    [{ ...valid, total_tokens: privateValue }, 'total_tokens_invalid'],
    [{ ...valid, total_tokens: 9 }, 'total_tokens_mismatch'],
  ];
  for (const field of ['input_tokens_details', 'output_tokens_details']) {
    cases.push(
      [{ ...valid, [field]: [] }, field + '_invalid_type'],
      [{ ...valid, [field]: { provider_private_tokens: privateValue } }, field + '_invalid_count'],
      [{ ...valid, [field]: { provider_private_tokens: 8 } }, field + '_exceeds_parent'],
    );
  }
  for (const [usage, expected] of cases) {
    assert.throws(() => actualTokens({ usage }), (error) => {
      assert.equal(error.usage_reason, expected);
      assert.equal(error.code, 'invalid_token_usage');
      assert.equal(error.statusCode, 502);
      assert.equal(error.status, 502);
      assert.equal(error.message, 'Provider did not return valid token usage');
      assert.doesNotMatch(JSON.stringify(error), /provider.private/);
      return true;
    });
  }
});

test('valid token usage keeps normalized totals and ignores detail metadata', () => {
  const expected = { input_tokens: 7, output_tokens: 3, total_tokens: 10 };
  assert.deepEqual(actualTokens({ usage: { input_tokens: 7, output_tokens: 3 } }), expected);
  assert.deepEqual(actualTokens({ usage: {
    ...expected, input_tokens_details: { cached_tokens: 7, metadata: 'opaque' },
    output_tokens_details: { reasoning_tokens: 3, nested_tokens_details: {} },
  } }), expected);
});
