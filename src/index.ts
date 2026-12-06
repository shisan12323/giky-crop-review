import { defineModule } from '@openpen/module-api'
import { cropReview } from './review'

export default defineModule({
  id: '@shisan12323/giky-crop-review',
  version: '0.1.0',
  contributes: { mcpTools: [cropReview] },
})
