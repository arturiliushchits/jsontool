import express from 'express'
import JsonValueValidator from '../core/validation/JsonValueValidator.js'
import SchemaStructureValidator from '../core/validation/SchemaStructureValidator.js'
import ValidationService from '../packages/validation/ValidationService.js'

const router = express.Router()
const schemaValidator = new SchemaStructureValidator()
const valueValidator = new JsonValueValidator()
const validationService = new ValidationService({
  schemaValidator,
  valueValidator,
})

router.post('/schema', (request, response) => {
  const { content } = request.body || {}
  if (typeof content !== 'string')
    return response.status(400).json({ error: 'content must be a string.' })
  return response.json(validationService.validateSchema(content))
})

router.post('/', (request, response) => {
  const { schema, data } = request.body || {}
  if (typeof schema !== 'string' || typeof data !== 'string') {
    return response
      .status(400)
      .json({ error: 'schema and data must be JSON strings.' })
  }

  return response.json(validationService.validateData(schema, data))
})

export default router
