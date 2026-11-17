/**
 * GraphQL Operation Documents
 *
 * All gql-tagged operations for the NextCalc Pro frontend.
 * Used with Apollo Client hooks (useQuery, useMutation, useSuspenseQuery).
 *
 * Operations match the GraphQL schema defined in packages/graphql/src/graphql/schema.graphql.
 */

import { graphql } from '@/lib/graphql/generated';

// ============================================================================
// FRAGMENTS
// ============================================================================

/** Minimal author/profile summary reused across worksheet, forum, and calculation queries */
export const USER_SUMMARY_FRAGMENT = graphql(`
  fragment UserSummary on User {
    id
    name
    image
  }
`);

/** Same minimal shape for fields typed as PublicUser (e.g. shared calculations) */
export const PUBLIC_USER_SUMMARY_FRAGMENT = graphql(`
  fragment PublicUserSummary on PublicUser {
    id
    name
    image
  }
`);

// ============================================================================
// USER MUTATIONS
// ============================================================================

/** Update the authenticated user's profile (name, bio) */
export const UPDATE_PROFILE_MUTATION = graphql(`
  mutation UpdateProfile($input: UpdateProfileInput!) {
    updateProfile(input: $input) {
      id
      name
      bio
      image
      updatedAt
    }
  }
`);

// ============================================================================
// WORKSHEET GALLERY QUERY
// ============================================================================

/**
 * GPU Lab gallery — public worksheets WITH content so the RSC page can
 * filter for simulation cells and derive per-card sim badges.
 * Served with a 60s PUBLIC cache hint by the publicWorksheets resolver.
 */
export const GPU_LAB_WORKSHEETS_QUERY = graphql(`
  query GpuLabWorksheets($limit: Int = 24, $offset: Int = 0) {
    publicWorksheets(limit: $limit, offset: $offset) {
      nodes {
        id
        title
        description
        views
        updatedAt
        content
        user {
          ...UserSummary
        }
      }
      pageInfo {
        totalCount
      }
    }
  }
`);

// ============================================================================
// CALCULATION MUTATIONS
// ============================================================================

/** Save a calculation to history */
export const SAVE_CALCULATION_MUTATION = graphql(`
  mutation SaveCalculation($input: SaveCalculationInput!) {
    saveCalculation(input: $input) {
      id
      expression
      result
      timestamp
    }
  }
`);

// ============================================================================
// SHARED CALCULATION QUERIES & MUTATIONS
// ============================================================================

/** Share a calculation and receive a short code */
export const SHARE_CALCULATION_MUTATION = graphql(`
  mutation ShareCalculation(
    $latex: String!
    $expression: String!
    $title: String
    $description: String
    $result: String
  ) {
    shareCalculation(
      latex: $latex
      expression: $expression
      title: $title
      description: $description
      result: $result
    ) {
      id
      shortCode
      latex
      expression
      title
      description
      result
      createdAt
    }
  }
`);

/** Get a shared calculation by short code */
export const SHARED_CALCULATION_QUERY = graphql(`
  query SharedCalculation($shortCode: String!) {
    sharedCalculation(shortCode: $shortCode) {
      id
      shortCode
      latex
      expression
      title
      description
      result
      createdAt
      expiresAt
      user {
        ...PublicUserSummary
      }
    }
  }
`);

// ============================================================================
// DASHBOARD RECENT ACTIVITY QUERY
// ============================================================================

/**
 * Combined recent activity for the profile dashboard.
 * Fetches last 10 calculations and last 10 worksheets so the client
 * can merge and sort them into a unified feed.
 */
export const DASHBOARD_RECENT_ACTIVITY_QUERY = graphql(`
  query DashboardRecentActivity($userId: ID!) {
    calculationHistory(limit: 10, offset: 0) {
      id
      expression
      result
      timestamp
    }
    worksheets(limit: 10, offset: 0, userId: $userId) {
      nodes {
        id
        title
        description
        visibility
        updatedAt
        createdAt
      }
      pageInfo {
        totalCount
        currentPage
        totalPages
        hasNextPage
        hasPreviousPage
      }
    }
  }
`);

// ============================================================================
// USER PROFILE & ANALYTICS QUERIES
// ============================================================================

/** Get a user's full profile dashboard data */
export const USER_PROFILE_QUERY = graphql(`
  query UserProfile($userId: ID!) {
    userProfile(userId: $userId) {
      user {
        id
        name
        image
        bio
        role
        createdAt
      }
      progress {
        id
        problemsSolved
        totalPoints
        streak
        longestStreak
        level
        experience
        lastActive
      }
      recentAchievements {
        id
        name
        description
        type
        icon
        points
        badgeUrl
        earnedAt
      }
      worksheetCount
      forumPostCount
      calculationCount
    }
  }
`);

/** Get a user's activity heatmap data */
export const USER_ACTIVITY_QUERY = graphql(`
  query UserActivity($userId: ID!, $days: Int) {
    userActivity(userId: $userId, days: $days) {
      date
      count
    }
  }
`);

/** Get a user's detailed analytics */
export const USER_ANALYTICS_QUERY = graphql(`
  query UserAnalytics($userId: ID!) {
    userAnalytics(userId: $userId) {
      topicMastery {
        topic
        mastery
        problemsSolved
      }
      accuracyTrend {
        date
        accuracy
      }
      practiceHistory {
        id
        topic
        score
        accuracy
        totalTime
        completedAt
      }
      streakHistory {
        date
        streak
      }
    }
  }
`);

/**
 * Worksheet realtime-sync operations (SSE subscription + polling fallback).
 * Typed documents so schema drift fails codegen/typecheck; the collab hook
 * serialises them with print() for its raw fetch / graphql-sse transports.
 */
export const WORKSHEET_SYNC_QUERY = graphql(`
  query WorksheetSync($worksheetId: ID!) {
    worksheet(id: $worksheetId) {
      id
      title
      content
      updatedAt
    }
  }
`);

export const WORKSHEET_UPDATED_SUBSCRIPTION = graphql(`
  subscription WorksheetUpdated($worksheetId: ID!) {
    worksheetUpdated(worksheetId: $worksheetId) {
      id
      title
      content
      version
      updatedAt
    }
  }
`);
