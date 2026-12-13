import assert from 'node:assert/strict'
import test from 'node:test'
import ValidationService from '../../server/packages/validation/ValidationService.js'

test('ValidationService injects validators and caches repeated schema checks', () => {
  let schemaCalls = 0
  const service = new ValidationService({
    schemaValidator: {
      validate(content) {
        schemaCalls++
        return content
          ? { valid: true, errors: [] }
          : { valid: false, errors: [] }
      },
    },
    valueValidator: {
      validate(_data, _schema) {
        return { valid: true, errors: [] }
      },
    },
  })

  assert.deepEqual(service.validateSchema('{"type":"object"}'), {
    valid: true,
    errors: [],
  })
  assert.deepEqual(service.validateSchema('{"type":"object"}'), {
    valid: true,
    errors: [],
  })
  assert.equal(schemaCalls, 1)
})

test('ValidationService delegates data validation to injected dependencies', () => {
  const service = new ValidationService({
    schemaValidator: {
      validate() {
        return { valid: true, errors: [] }
      },
    },
    valueValidator: {
      validate(data, schema) {
        return {
          valid: schema.type === 'object' && JSON.parse(data).name === 'Ada',
          errors: [],
        }
      },
    },
  })

  assert.equal(
    service.validateData('{"type":"object"}', '{"name":"Ada"}').valid,
    true,
  )
})
