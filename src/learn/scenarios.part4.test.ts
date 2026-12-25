import { describeScenarios } from './scenarioChecks'

// split across files so the slow model runs share the available cores
describeScenarios(3, 4)
