module.exports = {
  testEnvironment: 'node',
  testMatch: [
    '**/tests/**/*.test.js',
    '**/whitebox-tests/**/*.test.js',
    '**/bva-tests/**/*.test.js',
    '**/stateTransition-tests/**/*.test.js'
  ],
  collectCoverageFrom: [
    'src/controllers/**/*.js',
    'src/middlewares/**/*.js'
  ],
  coverageDirectory: 'coverage',
  verbose: true,
  clearMocks: true,
  restoreMocks: true,
  testTimeout: 10000
};
