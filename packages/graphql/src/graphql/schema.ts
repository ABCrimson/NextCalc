/**
 * GraphQL Schema Definition
 *
 * Complete type-safe GraphQL schema for NextCalc Pro.
 * Implements best practices:
 * - Clear type definitions with descriptions
 * - Proper error handling types
 * - Input validation types
 * - Pagination support
 * - Subscription support for real-time features
 *
 * @see https://www.apollographql.com/docs/apollo-server/schema/schema
 */

import { gql } from 'graphql-tag';

export const typeDefs = gql`
  """
  ISO 8601 date-time string
  """
  scalar DateTime

  """
  Arbitrary JSON value
  """
  scalar JSON

  """
  Static cache hints consumed by ApolloServerPluginCacheControl (server.ts).
  Types reached by publicly-cacheable root fields opt in via inheritMaxAge: true
  so they don't reset the root's maxAge to 0; user-scoped fields opt out with
  maxAge: 0 so any query selecting them stays uncacheable. Every usage names a
  scope: Apollo Server 6 rejects a nullable scope at startup. The inheritMaxAge
  types say PUBLIC, which never overrides a PRIVATE policy.
  """
  directive @cacheControl(
    maxAge: Int
    scope: CacheControlScope!
    inheritMaxAge: Boolean
  ) on FIELD_DEFINITION | OBJECT | INTERFACE | UNION

  """
  Cache scope for the @cacheControl directive
  """
  enum CacheControlScope {
    PUBLIC
    PRIVATE
  }

  # ============================================================================
  # USER TYPES
  # ============================================================================

  """
  User role determining access permissions
  """
  enum UserRole {
    USER
    MODERATOR
    ADMIN
  }

  """
  User account information
  """
  type User {
    id: ID!
    "Visible only to the user themself and to admins; null for everyone else."
    email: String @cacheControl(maxAge: 0, scope: PRIVATE)
    name: String
    image: String
    bio: String
    role: UserRole!
    createdAt: DateTime!
    updatedAt: DateTime!

    "User's worksheets"
    worksheets(
      limit: Int = 20
      offset: Int = 0
      visibility: WorksheetVisibility
    ): [Worksheet!]!

    "User's folders"
    folders: [Folder!]!

    "Total worksheet count"
    worksheetCount: Int!

    "User's forum posts"
    forumPosts(limit: Int = 20, offset: Int = 0): [ForumPost!]!

    "Number of the user's forum posts that are not deleted"
    forumPostCount: Int!

    "Upvotes received on the user's forum posts that are not deleted"
    totalUpvotes: Int!
  }

  """
  Public user information (for sharing features)
  """
  type PublicUser {
    id: ID!
    name: String
    image: String
  }

  # ============================================================================
  # PROFILE & ANALYTICS TYPES
  # ============================================================================

  """
  Full user profile with aggregated stats
  """
  type UserProfile {
    user: User!
    progress: UserProgress
    recentAchievements: [UserAchievement!]!
    worksheetCount: Int!
    forumPostCount: Int!
    calculationCount: Int!
  }

  """
  User learning progress and streak data
  """
  type UserProgress {
    id: ID!
    problemsSolved: Int!
    totalPoints: Int!
    streak: Int!
    longestStreak: Int!
    level: Int!
    experience: Int!
    lastActive: DateTime
  }

  """
  Achievement earned by a user
  """
  type UserAchievement {
    id: ID!
    name: String!
    description: String!
    type: String!
    """
    Icon name or emoji; null when the achievement has none
    """
    icon: String
    points: Int!
    badgeUrl: String
    earnedAt: DateTime!
  }

  """
  Single day of user activity (for heatmap)
  """
  type ActivityDay {
    date: String!
    count: Int!
  }

  """
  Topic mastery entry for analytics
  """
  type TopicMasteryEntry {
    topic: String!
    mastery: Float!
    problemsSolved: Int!
  }

  """
  Accuracy data point over time
  """
  type AccuracyPoint {
    date: String!
    accuracy: Float!
  }

  """
  Summary of a practice session
  """
  type PracticeSessionSummary {
    id: ID!
    """
    Practised topic; null for a session drawn from all topics
    """
    topic: String
    score: Float!
    accuracy: Float!
    totalTime: Int!
    completedAt: DateTime
  }

  """
  Streak data point over time
  """
  type StreakPoint {
    date: String!
    streak: Int!
  }

  """
  Aggregated user analytics data
  """
  type UserAnalytics {
    topicMastery: [TopicMasteryEntry!]!
    accuracyTrend: [AccuracyPoint!]!
    practiceHistory: [PracticeSessionSummary!]!
    streakHistory: [StreakPoint!]!
  }

  # ============================================================================
  # WORKSHEET TYPES
  # ============================================================================

  """
  Worksheet visibility level
  """
  enum WorksheetVisibility {
    PRIVATE
    UNLISTED
    PUBLIC
  }

  """
  Worksheet sharing permission level
  """
  enum SharePermission {
    VIEW
    EDIT
  }

  """
  Complete worksheet with cells
  """
  type Worksheet @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    id: ID!
    title: String!
    description: String

    "Worksheet cells: a JSON array of cells in the shape of the @nextcalc/contracts worksheetCellSchema (discriminated on kind), at most 1000 cells; bigint and non-finite variable values carry the $bigint / $number tags of worksheetJsonReplacer"
    content: JSON!
    visibility: WorksheetVisibility!
    views: Int!

    "Optimistic-concurrency revision, incremented on every update"
    version: Int!
    createdAt: DateTime!
    updatedAt: DateTime!

    "Worksheet owner"
    user: User!

    "Folder containing this worksheet"
    folder: Folder

    "Users this worksheet is shared with"
    shares: [WorksheetShare!]!
  }

  """
  Worksheet sharing information
  """
  type WorksheetShare {
    id: ID!
    sharedWith: String!
    permission: SharePermission!
    createdAt: DateTime!
    worksheet: Worksheet!
  }

  """
  Folder for organizing worksheets
  """
  type Folder {
    id: ID!
    name: String!
    description: String
    createdAt: DateTime!
    updatedAt: DateTime!

    "Folder owner"
    user: User!

    "Parent folder (null for root)"
    parent: Folder

    "Child folders"
    children: [Folder!]!

    "Worksheets in this folder"
    worksheets(limit: Int = 50, offset: Int = 0): [Worksheet!]!
  }

  # ============================================================================
  # FORUM TYPES
  # ============================================================================

  """
  Order of a forum post listing; pinned posts come first in every order
  """
  enum ForumSort {
    "Ranked by upvotes and comments, decayed by post age"
    HOT
    "Newest first"
    NEW
    "Most upvoted first"
    TOP
  }

  """
  Forum post in the community
  """
  type ForumPost @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    id: ID!
    title: String!
    content: String!
    tags: [String!]!
    views: Int!
    isPinned: Boolean!
    isClosed: Boolean!
    createdAt: DateTime!
    updatedAt: DateTime!

    "Post author"
    user: User!

    "Post comments"
    comments(limit: Int = 20, offset: Int = 0): [Comment!]!

    "Total number of comments (including replies)"
    commentCount: Int!

    "Number of upvotes"
    upvoteCount: Int!

    "Whether the current user has upvoted"
    hasUpvoted: Boolean! @cacheControl(maxAge: 0, scope: PRIVATE)
  }

  """
  Comment on a forum post
  """
  type Comment {
    id: ID!
    content: String!
    createdAt: DateTime!
    updatedAt: DateTime!

    "Comment author"
    user: User!

    "Parent post"
    post: ForumPost!

    "Parent comment (for replies)"
    parent: Comment

    "Replies to this comment"
    replies(limit: Int = 50, offset: Int = 0): [Comment!]!

    "Number of upvotes"
    upvoteCount: Int!

    "Whether the current user has upvoted"
    hasUpvoted: Boolean!
  }

  """
  Paginated forum post list
  """
  type ForumPostConnection @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    nodes: [ForumPost!]!
    pageInfo: PageInfo!
  }

  # ============================================================================
  # PAGINATION TYPES (offset-based, legacy)
  # ============================================================================

  """
  Offset-based pagination information (legacy)
  """
  type PageInfo @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    hasNextPage: Boolean!
    hasPreviousPage: Boolean!
    totalCount: Int!
    currentPage: Int!
    totalPages: Int!
  }

  """
  Offset-paginated worksheet list (legacy)
  """
  type WorksheetConnection @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    nodes: [Worksheet!]!
    pageInfo: PageInfo!
  }

  # ============================================================================
  # CURSOR-BASED PAGINATION TYPES (Relay-style)
  # ============================================================================

  """
  Cursor-based pagination information following the Relay specification
  """
  type CursorPageInfo @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    "Whether there are more items after the last edge"
    hasNextPage: Boolean!
    "Whether there are more items before the first edge"
    hasPreviousPage: Boolean!
    "Cursor of the first edge in the current page"
    startCursor: String
    "Cursor of the last edge in the current page"
    endCursor: String
  }

  """
  Cursor-paginated worksheet list
  """
  type WorksheetCursorConnection @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    edges: [WorksheetEdge!]!
    pageInfo: CursorPageInfo!
    totalCount: Int!
  }

  """
  A worksheet edge in a cursor-paginated connection
  """
  type WorksheetEdge @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    node: Worksheet!
    cursor: String!
  }

  """
  Cursor-paginated folder list
  """
  type FolderCursorConnection {
    edges: [FolderEdge!]!
    pageInfo: CursorPageInfo!
    totalCount: Int!
  }

  """
  A folder edge in a cursor-paginated connection
  """
  type FolderEdge {
    node: Folder!
    cursor: String!
  }

  """
  Cursor-paginated forum post list
  """
  type ForumPostCursorConnection @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    edges: [ForumPostEdge!]!
    pageInfo: CursorPageInfo!
    totalCount: Int!
  }

  """
  A forum post edge in a cursor-paginated connection
  """
  type ForumPostEdge @cacheControl(inheritMaxAge: true, scope: PUBLIC) {
    node: ForumPost!
    cursor: String!
  }

  """
  Cursor-paginated calculation history list
  """
  type CalculationHistoryCursorConnection {
    edges: [CalculationHistoryEdge!]!
    pageInfo: CursorPageInfo!
    totalCount: Int!
  }

  """
  A calculation history edge in a cursor-paginated connection
  """
  type CalculationHistoryEdge {
    node: CalculationHistory!
    cursor: String!
  }

  # ============================================================================
  # INPUT TYPES
  # ============================================================================

  """
  Input for creating a new worksheet
  """
  input CreateWorksheetInput {
    title: String!
    description: String

    "Worksheet cells: a JSON array of cells in the shape of the @nextcalc/contracts worksheetCellSchema (discriminated on kind), at most 1000 cells; bigint and non-finite variable values carry the $bigint / $number tags of worksheetJsonReplacer"
    content: JSON!
    visibility: WorksheetVisibility = PRIVATE
    folderId: ID
  }

  """
  Input for updating a worksheet
  """
  input UpdateWorksheetInput {
    title: String
    description: String

    "Worksheet cells: a JSON array of cells in the shape of the @nextcalc/contracts worksheetCellSchema (discriminated on kind), at most 1000 cells; bigint and non-finite variable values carry the $bigint / $number tags of worksheetJsonReplacer"
    content: JSON
    visibility: WorksheetVisibility
    folderId: ID
  }

  """
  Input for sharing a worksheet
  """
  input ShareWorksheetInput {
    worksheetId: ID!
    sharedWith: String!
    permission: SharePermission = VIEW
  }

  """
  Input for creating a folder
  """
  input CreateFolderInput {
    name: String!
    description: String
    parentId: ID
  }

  """
  Input for updating a folder
  """
  input UpdateFolderInput {
    name: String
    description: String
    parentId: ID
  }

  """
  Input for creating a forum post
  """
  input CreateForumPostInput {
    title: String!
    content: String!
    tags: [String!]!
  }

  """
  Input for updating a forum post
  """
  input UpdateForumPostInput {
    title: String
    content: String
    tags: [String!]
  }

  """
  Input for creating a comment
  """
  input CreateCommentInput {
    postId: ID!
    content: String!
    parentId: ID
  }

  """
  Input for updating a comment
  """
  input UpdateCommentInput {
    content: String!
  }

  """
  Input for calculation operations
  """
  input CalculationInput {
    expression: String!
    variables: JSON
    precision: Int = 16
  }

  """
  A calculator history entry as the calculator displayed it
  """
  input SaveCalculationInput {
    expression: String!
    "The result the calculator showed (evaluated with its angle unit and mode)"
    result: String!
    "Calculator mode: approximate, exact, or scientific"
    mode: String
    "Optional LaTeX representation of the expression"
    latex: String
  }

  # ============================================================================
  # CALCULATION TYPES
  # ============================================================================

  """
  Result of a calculation operation
  """
  type CalculationResult {
    input: String!
    result: String!
    formatted: String!
    variables: JSON
    timestamp: DateTime!
  }

  """
  Calculation history entry
  """
  type CalculationHistory {
    id: ID!
    userId: ID!
    expression: String!
    result: String!
    variables: JSON
    timestamp: DateTime!
  }

  # ============================================================================
  # UPVOTE TYPES
  # ============================================================================

  """
  Target type for upvotes
  """
  enum UpvoteTargetType {
    POST
    COMMENT
  }

  """
  Result of an upvote toggle
  """
  type UpvoteResult {
    "Whether the item is now upvoted"
    upvoted: Boolean!
    "New total upvote count"
    upvoteCount: Int!
  }

  # ============================================================================
  # SHARED CALCULATION TYPES
  # ============================================================================

  """
  A publicly shared calculation with a short URL code
  """
  type SharedCalculation {
    id: ID!
    shortCode: String!
    latex: String!
    expression: String!
    title: String
    description: String
    result: String
    createdAt: DateTime!
    expiresAt: DateTime
    user: PublicUser
  }

  # ============================================================================
  # QUERIES
  # ============================================================================

  type Query {
    """
    Get currently authenticated user
    """
    me: User

    """
    Get user by ID
    """
    user(id: ID!): User

    """
    Get worksheet by ID
    """
    worksheet(id: ID!): Worksheet

    """
    Get paginated list of worksheets
    """
    worksheets(
      limit: Int = 20
      offset: Int = 0
      visibility: WorksheetVisibility
      userId: ID
      folderId: ID
      searchQuery: String
    ): WorksheetConnection!

    """
    Get public worksheets (gallery)
    """
    publicWorksheets(
      limit: Int = 20
      offset: Int = 0
      searchQuery: String
    ): WorksheetConnection!

    """
    Get folder by ID
    """
    folder(id: ID!): Folder

    """
    Get user's folders
    """
    folders(userId: ID): [Folder!]!

    """
    Get forum post by ID
    """
    forumPost(id: ID!): ForumPost

    """
    Get paginated forum posts
    """
    forumPosts(
      limit: Int = 20
      offset: Int = 0
      tags: [String!]
      searchQuery: String
      sort: ForumSort = NEW
    ): ForumPostConnection!

    """
    Get comments for a post
    """
    comments(
      postId: ID!
      limit: Int = 20
      offset: Int = 0
    ): [Comment!]!

    """
    Perform a calculation
    """
    calculate(input: CalculationInput!): CalculationResult!

    """
    Get calculation history
    """
    calculationHistory(
      limit: Int = 50
      offset: Int = 0
    ): [CalculationHistory!]!

    """
    Get full user profile with stats
    """
    userProfile(userId: ID!): UserProfile

    """
    Get user activity data for heatmap
    """
    userActivity(userId: ID!, days: Int = 365): [ActivityDay!]!

    """
    Get user analytics (mastery, accuracy, practice history)
    """
    userAnalytics(userId: ID!): UserAnalytics

    """
    Get a shared calculation by its short code
    """
    sharedCalculation(shortCode: String!): SharedCalculation

    """
    Health check endpoint
    """
    health: HealthStatus!

    # ------------------------------------------------------------------
    # Cursor-based pagination queries (Relay-style)
    # ------------------------------------------------------------------

    """
    Get cursor-paginated worksheets with filtering
    """
    worksheetsConnection(
      "Number of items to fetch (max 100)"
      first: Int = 20
      "Cursor to start fetching after"
      after: String
      "Number of items to fetch before the cursor"
      last: Int
      "Cursor to start fetching before"
      before: String
      visibility: WorksheetVisibility
      userId: ID
      folderId: ID
      searchQuery: String
    ): WorksheetCursorConnection!

    """
    Get cursor-paginated public worksheets (gallery)
    """
    publicWorksheetsConnection(
      "Number of items to fetch (max 100)"
      first: Int = 20
      "Cursor to start fetching after"
      after: String
      "Number of items to fetch before the cursor"
      last: Int
      "Cursor to start fetching before"
      before: String
      searchQuery: String
    ): WorksheetCursorConnection!

    """
    Get cursor-paginated folders
    """
    foldersConnection(
      "Number of items to fetch (max 100)"
      first: Int = 20
      "Cursor to start fetching after"
      after: String
      "Number of items to fetch before the cursor"
      last: Int
      "Cursor to start fetching before"
      before: String
      userId: ID
    ): FolderCursorConnection!

    """
    Get cursor-paginated forum posts
    """
    forumPostsConnection(
      "Number of items to fetch (max 100)"
      first: Int = 20
      "Cursor to start fetching after"
      after: String
      "Number of items to fetch before the cursor"
      last: Int
      "Cursor to start fetching before"
      before: String
      tags: [String!]
      searchQuery: String
    ): ForumPostCursorConnection!

    """
    Get cursor-paginated calculation history
    """
    calculationHistoryConnection(
      "Number of items to fetch (max 100)"
      first: Int = 50
      "Cursor to start fetching after"
      after: String
      "Number of items to fetch before the cursor"
      last: Int
      "Cursor to start fetching before"
      before: String
    ): CalculationHistoryCursorConnection!
  }

  # ============================================================================
  # MUTATIONS
  # ============================================================================

  """
  Input for updating user profile information
  """
  input UpdateProfileInput {
    name: String
    bio: String
  }

  type Mutation {
    """
    Update the authenticated user's profile (name, bio)
    """
    updateProfile(input: UpdateProfileInput!): User!

    """
    Create a new worksheet
    """
    createWorksheet(input: CreateWorksheetInput!): Worksheet!

    """
    Update an existing worksheet
    """
    updateWorksheet(id: ID!, input: UpdateWorksheetInput!): Worksheet!

    """
    Delete a worksheet (soft delete)
    """
    deleteWorksheet(id: ID!): Boolean!

    """
    Share a worksheet with another user
    """
    shareWorksheet(input: ShareWorksheetInput!): WorksheetShare!

    """
    Remove worksheet share
    """
    unshareWorksheet(worksheetId: ID!, shareId: ID!): Boolean!

    """
    Create a new folder
    """
    createFolder(input: CreateFolderInput!): Folder!

    """
    Update a folder
    """
    updateFolder(id: ID!, input: UpdateFolderInput!): Folder!

    """
    Delete a folder
    """
    deleteFolder(id: ID!): Boolean!

    """
    Create a forum post
    """
    createForumPost(input: CreateForumPostInput!): ForumPost!

    """
    Update a forum post
    """
    updateForumPost(id: ID!, input: UpdateForumPostInput!): ForumPost!

    """
    Delete a forum post (soft delete)
    """
    deleteForumPost(id: ID!): Boolean!

    """
    Create a comment
    """
    createComment(input: CreateCommentInput!): Comment!

    """
    Update a comment
    """
    updateComment(id: ID!, input: UpdateCommentInput!): Comment!

    """
    Delete a comment (soft delete)
    """
    deleteComment(id: ID!): Boolean!

    """
    Toggle upvote on a post or comment
    """
    toggleUpvote(targetId: ID!, targetType: UpvoteTargetType!): UpvoteResult!

    """
    Save calculation to history
    """
    saveCalculation(input: SaveCalculationInput!): CalculationHistory!

    """
    Clear calculation history
    """
    clearCalculationHistory: Boolean!

    """
    Share a calculation and receive a short link code.
    Does not require authentication — anonymous shares are allowed.
    """
    shareCalculation(
      latex: String!
      expression: String!
      title: String
      description: String
      result: String
    ): SharedCalculation!

    """
    Increment worksheet view count
    """
    incrementWorksheetViews(id: ID!): Boolean!
  }

  # ============================================================================
  # SUBSCRIPTIONS
  # ============================================================================

  type Subscription {
    """
    Subscribe to worksheet changes for real-time collaboration
    """
    worksheetUpdated(worksheetId: ID!): Worksheet!

    """
    Subscribe to user's worksheet list changes
    """
    userWorksheetsChanged(userId: ID!): [Worksheet!]!
  }

  # ============================================================================
  # UTILITY TYPES
  # ============================================================================

  """
  System health status
  """
  type HealthStatus {
    status: String!
    timestamp: DateTime!
    database: ServiceStatus!
    redis: ServiceStatus!
    version: String!
  }

  """
  Service health status
  """
  type ServiceStatus {
    status: String!
    latency: Int
    error: String
  }
`;
