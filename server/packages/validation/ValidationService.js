/**
 * @typedef {object} ValidationError
 * @property {string} path
 * @property {string} keyword
 * @property {string} message
 */

/**
 * @typedef {object} ValidationResult
 * @property {boolean} valid
 * @property {ValidationError[]} errors
 * @property {string=} target
 */

/**
 * @typedef {object} ValidationDependencies
 * @property {{validate(rawText: string): ValidationResult}} schemaValidator
 * @property {{validate(rawText: string, schema: object): ValidationResult}} valueValidator
 * @property {number=} cacheSize
 */

/**
 * Public validation service contract.
 * External validators and the cache size are injected; HTTP and storage concerns stay outside.
 */
export default class ValidationService {
  /**
   * @param {ValidationDependencies} dependencies
   */
  constructor({ schemaValidator, valueValidator, cacheSize = 128 }) {
    if (!schemaValidator?.validate || !valueValidator?.validate) {
      throw new TypeError('Schema and value validators are required.')
    }
    this.schemaValidator = schemaValidator
    this.valueValidator = valueValidator
    this.cacheSize = cacheSize
    this.schemaCache = new Map()
    this.dataCache = new Map()
  }

  /**
   * Validate JSON Schema source text.
   * @param {string} content
   * @returns {ValidationResult}
   */
  validateSchema(content) {
    if (typeof content !== 'string') {
      return this.invalidRequest('content must be a string.')
    }
    return this.cached(this.schemaCache, content, () =>
      this.schemaValidator.validate(content),
    )
  }

  /**
   * Validate JSON data against a JSON Schema source text.
   * @param {string} schema
   * @param {string} data
   * @returns {ValidationResult}
   */
  validateData(schema, data) {
    if (typeof schema !== 'string' || typeof data !== 'string') {
      return this.invalidRequest('schema and data must be JSON strings.')
    }

    const key = `${schema.length}:${schema}|${data.length}:${data}`
    return this.cached(this.dataCache, key, () => {
      const schemaResult = this.validateSchema(schema)
      if (!schemaResult.valid) {
        return { ...schemaResult, target: 'schema' }
      }
      try {
        return this.valueValidator.validate(data, JSON.parse(schema))
      } catch (error) {
        return {
          valid: false,
          errors: [
            {
              path: '/',
              keyword: 'parse',
              message: error.message,
            },
          ],
        }
      }
    })
  }

  cached(cache, key, operation) {
    if (cache.has(key)) {
      const result = cache.get(key)
      cache.delete(key)
      cache.set(key, result)
      return result
    }
    const result = operation()
    cache.set(key, result)
    if (cache.size > this.cacheSize) {
      cache.delete(cache.keys().next().value)
    }
    return result
  }

  invalidRequest(message) {
    return {
      valid: false,
      errors: [{ path: '/', keyword: 'request', message }],
      target: 'request',
    }
  }
}
