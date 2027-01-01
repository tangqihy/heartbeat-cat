import path from 'node:path'

// Both runtime bundles and the source tree sit two levels below their root.
export const dataRoot = path.resolve(__dirname, '../../shared/data')
