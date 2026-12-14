// Runs before every e2e test file. The app refuses to start without a JWT secret, and
// these values must never be real ones. dotenv does not overwrite variables that are
// already set, so a developer's .env file cannot leak into the tests.
process.env.JWT_SECRET = 'e2e-test-secret-never-use-in-production';
process.env.MPESA_CALLBACK_BASE_URL = 'https://api.example.test';
process.env.MPESA_CALLBACK_SECRET = 'e2e-callback-secret';