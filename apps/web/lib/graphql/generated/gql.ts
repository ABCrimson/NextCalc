import * as types from './graphql';
import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  query ForumPosts($limit: Int = 20, $offset: Int = 0, $tags: [String!], $searchQuery: String) {\n    forumPosts(limit: $limit, offset: $offset, tags: $tags, searchQuery: $searchQuery) {\n      nodes {\n        id\n        title\n        content\n        tags\n        views\n        isPinned\n        isClosed\n        createdAt\n        upvoteCount\n        hasUpvoted\n        user {\n          ...UserSummary\n        }\n        commentCount\n      }\n      pageInfo {\n        hasNextPage\n        hasPreviousPage\n        totalCount\n        currentPage\n        totalPages\n      }\n    }\n  }\n": typeof types.ForumPostsDocument,
    "\n  query ForumPost($id: ID!) {\n    forumPost(id: $id) {\n      id\n      title\n      content\n      tags\n      views\n      isPinned\n      isClosed\n      createdAt\n      updatedAt\n      commentCount\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n        bio\n        role\n        createdAt\n      }\n      comments(limit: 100) {\n        id\n        content\n        createdAt\n        upvoteCount\n        hasUpvoted\n        user {\n          ...UserSummary\n        }\n        parent {\n          id\n        }\n        replies {\n          id\n          content\n          createdAt\n          upvoteCount\n          hasUpvoted\n          user {\n            ...UserSummary\n          }\n        }\n      }\n    }\n  }\n": typeof types.ForumPostDocument,
    "\n  query ForumUserProfile($id: ID!) {\n    user(id: $id) {\n      id\n      name\n      image\n      bio\n      role\n      createdAt\n      worksheetCount\n      forumPosts(limit: 50) {\n        id\n        title\n        tags\n        createdAt\n        upvoteCount\n        views\n      }\n    }\n  }\n": typeof types.ForumUserProfileDocument,
    "\n  mutation CreateForumPost($input: CreateForumPostInput!) {\n    createForumPost(input: $input) {\n      id\n      title\n      content\n      tags\n      views\n      isPinned\n      isClosed\n      createdAt\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n      }\n    }\n  }\n": typeof types.CreateForumPostDocument,
    "\n  mutation DeleteForumPost($id: ID!) {\n    deleteForumPost(id: $id)\n  }\n": typeof types.DeleteForumPostDocument,
    "\n  mutation ToggleUpvote($targetId: ID!, $targetType: UpvoteTargetType!) {\n    toggleUpvote(targetId: $targetId, targetType: $targetType) {\n      upvoted\n      upvoteCount\n    }\n  }\n": typeof types.ToggleUpvoteDocument,
    "\n  mutation CreateComment($input: CreateCommentInput!) {\n    createComment(input: $input) {\n      id\n      content\n      createdAt\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n      }\n      parent {\n        id\n      }\n      replies {\n        id\n      }\n    }\n  }\n": typeof types.CreateCommentDocument,
    "\n  mutation DeleteComment($id: ID!) {\n    deleteComment(id: $id)\n  }\n": typeof types.DeleteCommentDocument,
    "\n  fragment UserSummary on User {\n    id\n    name\n    image\n  }\n": typeof types.UserSummaryFragmentDoc,
    "\n  fragment PublicUserSummary on PublicUser {\n    id\n    name\n    image\n  }\n": typeof types.PublicUserSummaryFragmentDoc,
    "\n  mutation UpdateProfile($input: UpdateProfileInput!) {\n    updateProfile(input: $input) {\n      id\n      name\n      bio\n      image\n      updatedAt\n    }\n  }\n": typeof types.UpdateProfileDocument,
    "\n  query GpuLabWorksheets($limit: Int = 24, $offset: Int = 0) {\n    publicWorksheets(limit: $limit, offset: $offset) {\n      nodes {\n        id\n        title\n        description\n        views\n        updatedAt\n        content\n        user {\n          ...UserSummary\n        }\n      }\n      pageInfo {\n        totalCount\n      }\n    }\n  }\n": typeof types.GpuLabWorksheetsDocument,
    "\n  mutation SaveCalculation($input: SaveCalculationInput!) {\n    saveCalculation(input: $input) {\n      id\n      expression\n      result\n      timestamp\n    }\n  }\n": typeof types.SaveCalculationDocument,
    "\n  mutation ShareCalculation(\n    $latex: String!\n    $expression: String!\n    $title: String\n    $description: String\n    $result: String\n  ) {\n    shareCalculation(\n      latex: $latex\n      expression: $expression\n      title: $title\n      description: $description\n      result: $result\n    ) {\n      id\n      shortCode\n      latex\n      expression\n      title\n      description\n      result\n      createdAt\n    }\n  }\n": typeof types.ShareCalculationDocument,
    "\n  query SharedCalculation($shortCode: String!) {\n    sharedCalculation(shortCode: $shortCode) {\n      id\n      shortCode\n      latex\n      expression\n      title\n      description\n      result\n      createdAt\n      expiresAt\n      user {\n        ...PublicUserSummary\n      }\n    }\n  }\n": typeof types.SharedCalculationDocument,
    "\n  query DashboardRecentActivity($userId: ID!) {\n    calculationHistory(limit: 10, offset: 0) {\n      id\n      expression\n      result\n      timestamp\n    }\n    worksheets(limit: 10, offset: 0, userId: $userId) {\n      nodes {\n        id\n        title\n        description\n        visibility\n        updatedAt\n        createdAt\n      }\n      pageInfo {\n        totalCount\n        currentPage\n        totalPages\n        hasNextPage\n        hasPreviousPage\n      }\n    }\n  }\n": typeof types.DashboardRecentActivityDocument,
    "\n  query UserProfile($userId: ID!) {\n    userProfile(userId: $userId) {\n      user {\n        id\n        name\n        image\n        bio\n        role\n        createdAt\n      }\n      progress {\n        id\n        problemsSolved\n        totalPoints\n        streak\n        longestStreak\n        level\n        experience\n        lastActive\n      }\n      recentAchievements {\n        id\n        name\n        description\n        type\n        icon\n        points\n        badgeUrl\n        earnedAt\n      }\n      worksheetCount\n      forumPostCount\n      calculationCount\n    }\n  }\n": typeof types.UserProfileDocument,
    "\n  query UserActivity($userId: ID!, $days: Int) {\n    userActivity(userId: $userId, days: $days) {\n      date\n      count\n    }\n  }\n": typeof types.UserActivityDocument,
    "\n  query UserAnalytics($userId: ID!) {\n    userAnalytics(userId: $userId) {\n      topicMastery {\n        topic\n        mastery\n        problemsSolved\n      }\n      accuracyTrend {\n        date\n        accuracy\n      }\n      practiceHistory {\n        id\n        topic\n        score\n        accuracy\n        totalTime\n        completedAt\n      }\n      streakHistory {\n        date\n        streak\n      }\n    }\n  }\n": typeof types.UserAnalyticsDocument,
    "\n  query WorksheetSync($worksheetId: ID!) {\n    worksheet(id: $worksheetId) {\n      id\n      title\n      content\n      updatedAt\n    }\n  }\n": typeof types.WorksheetSyncDocument,
    "\n  subscription WorksheetUpdated($worksheetId: ID!) {\n    worksheetUpdated(worksheetId: $worksheetId) {\n      id\n      title\n      content\n      version\n      updatedAt\n    }\n  }\n": typeof types.WorksheetUpdatedDocument,
};
const documents: Documents = {
    "\n  query ForumPosts($limit: Int = 20, $offset: Int = 0, $tags: [String!], $searchQuery: String) {\n    forumPosts(limit: $limit, offset: $offset, tags: $tags, searchQuery: $searchQuery) {\n      nodes {\n        id\n        title\n        content\n        tags\n        views\n        isPinned\n        isClosed\n        createdAt\n        upvoteCount\n        hasUpvoted\n        user {\n          ...UserSummary\n        }\n        commentCount\n      }\n      pageInfo {\n        hasNextPage\n        hasPreviousPage\n        totalCount\n        currentPage\n        totalPages\n      }\n    }\n  }\n": types.ForumPostsDocument,
    "\n  query ForumPost($id: ID!) {\n    forumPost(id: $id) {\n      id\n      title\n      content\n      tags\n      views\n      isPinned\n      isClosed\n      createdAt\n      updatedAt\n      commentCount\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n        bio\n        role\n        createdAt\n      }\n      comments(limit: 100) {\n        id\n        content\n        createdAt\n        upvoteCount\n        hasUpvoted\n        user {\n          ...UserSummary\n        }\n        parent {\n          id\n        }\n        replies {\n          id\n          content\n          createdAt\n          upvoteCount\n          hasUpvoted\n          user {\n            ...UserSummary\n          }\n        }\n      }\n    }\n  }\n": types.ForumPostDocument,
    "\n  query ForumUserProfile($id: ID!) {\n    user(id: $id) {\n      id\n      name\n      image\n      bio\n      role\n      createdAt\n      worksheetCount\n      forumPosts(limit: 50) {\n        id\n        title\n        tags\n        createdAt\n        upvoteCount\n        views\n      }\n    }\n  }\n": types.ForumUserProfileDocument,
    "\n  mutation CreateForumPost($input: CreateForumPostInput!) {\n    createForumPost(input: $input) {\n      id\n      title\n      content\n      tags\n      views\n      isPinned\n      isClosed\n      createdAt\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n      }\n    }\n  }\n": types.CreateForumPostDocument,
    "\n  mutation DeleteForumPost($id: ID!) {\n    deleteForumPost(id: $id)\n  }\n": types.DeleteForumPostDocument,
    "\n  mutation ToggleUpvote($targetId: ID!, $targetType: UpvoteTargetType!) {\n    toggleUpvote(targetId: $targetId, targetType: $targetType) {\n      upvoted\n      upvoteCount\n    }\n  }\n": types.ToggleUpvoteDocument,
    "\n  mutation CreateComment($input: CreateCommentInput!) {\n    createComment(input: $input) {\n      id\n      content\n      createdAt\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n      }\n      parent {\n        id\n      }\n      replies {\n        id\n      }\n    }\n  }\n": types.CreateCommentDocument,
    "\n  mutation DeleteComment($id: ID!) {\n    deleteComment(id: $id)\n  }\n": types.DeleteCommentDocument,
    "\n  fragment UserSummary on User {\n    id\n    name\n    image\n  }\n": types.UserSummaryFragmentDoc,
    "\n  fragment PublicUserSummary on PublicUser {\n    id\n    name\n    image\n  }\n": types.PublicUserSummaryFragmentDoc,
    "\n  mutation UpdateProfile($input: UpdateProfileInput!) {\n    updateProfile(input: $input) {\n      id\n      name\n      bio\n      image\n      updatedAt\n    }\n  }\n": types.UpdateProfileDocument,
    "\n  query GpuLabWorksheets($limit: Int = 24, $offset: Int = 0) {\n    publicWorksheets(limit: $limit, offset: $offset) {\n      nodes {\n        id\n        title\n        description\n        views\n        updatedAt\n        content\n        user {\n          ...UserSummary\n        }\n      }\n      pageInfo {\n        totalCount\n      }\n    }\n  }\n": types.GpuLabWorksheetsDocument,
    "\n  mutation SaveCalculation($input: SaveCalculationInput!) {\n    saveCalculation(input: $input) {\n      id\n      expression\n      result\n      timestamp\n    }\n  }\n": types.SaveCalculationDocument,
    "\n  mutation ShareCalculation(\n    $latex: String!\n    $expression: String!\n    $title: String\n    $description: String\n    $result: String\n  ) {\n    shareCalculation(\n      latex: $latex\n      expression: $expression\n      title: $title\n      description: $description\n      result: $result\n    ) {\n      id\n      shortCode\n      latex\n      expression\n      title\n      description\n      result\n      createdAt\n    }\n  }\n": types.ShareCalculationDocument,
    "\n  query SharedCalculation($shortCode: String!) {\n    sharedCalculation(shortCode: $shortCode) {\n      id\n      shortCode\n      latex\n      expression\n      title\n      description\n      result\n      createdAt\n      expiresAt\n      user {\n        ...PublicUserSummary\n      }\n    }\n  }\n": types.SharedCalculationDocument,
    "\n  query DashboardRecentActivity($userId: ID!) {\n    calculationHistory(limit: 10, offset: 0) {\n      id\n      expression\n      result\n      timestamp\n    }\n    worksheets(limit: 10, offset: 0, userId: $userId) {\n      nodes {\n        id\n        title\n        description\n        visibility\n        updatedAt\n        createdAt\n      }\n      pageInfo {\n        totalCount\n        currentPage\n        totalPages\n        hasNextPage\n        hasPreviousPage\n      }\n    }\n  }\n": types.DashboardRecentActivityDocument,
    "\n  query UserProfile($userId: ID!) {\n    userProfile(userId: $userId) {\n      user {\n        id\n        name\n        image\n        bio\n        role\n        createdAt\n      }\n      progress {\n        id\n        problemsSolved\n        totalPoints\n        streak\n        longestStreak\n        level\n        experience\n        lastActive\n      }\n      recentAchievements {\n        id\n        name\n        description\n        type\n        icon\n        points\n        badgeUrl\n        earnedAt\n      }\n      worksheetCount\n      forumPostCount\n      calculationCount\n    }\n  }\n": types.UserProfileDocument,
    "\n  query UserActivity($userId: ID!, $days: Int) {\n    userActivity(userId: $userId, days: $days) {\n      date\n      count\n    }\n  }\n": types.UserActivityDocument,
    "\n  query UserAnalytics($userId: ID!) {\n    userAnalytics(userId: $userId) {\n      topicMastery {\n        topic\n        mastery\n        problemsSolved\n      }\n      accuracyTrend {\n        date\n        accuracy\n      }\n      practiceHistory {\n        id\n        topic\n        score\n        accuracy\n        totalTime\n        completedAt\n      }\n      streakHistory {\n        date\n        streak\n      }\n    }\n  }\n": types.UserAnalyticsDocument,
    "\n  query WorksheetSync($worksheetId: ID!) {\n    worksheet(id: $worksheetId) {\n      id\n      title\n      content\n      updatedAt\n    }\n  }\n": types.WorksheetSyncDocument,
    "\n  subscription WorksheetUpdated($worksheetId: ID!) {\n    worksheetUpdated(worksheetId: $worksheetId) {\n      id\n      title\n      content\n      version\n      updatedAt\n    }\n  }\n": types.WorksheetUpdatedDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ForumPosts($limit: Int = 20, $offset: Int = 0, $tags: [String!], $searchQuery: String) {\n    forumPosts(limit: $limit, offset: $offset, tags: $tags, searchQuery: $searchQuery) {\n      nodes {\n        id\n        title\n        content\n        tags\n        views\n        isPinned\n        isClosed\n        createdAt\n        upvoteCount\n        hasUpvoted\n        user {\n          ...UserSummary\n        }\n        commentCount\n      }\n      pageInfo {\n        hasNextPage\n        hasPreviousPage\n        totalCount\n        currentPage\n        totalPages\n      }\n    }\n  }\n"): (typeof documents)["\n  query ForumPosts($limit: Int = 20, $offset: Int = 0, $tags: [String!], $searchQuery: String) {\n    forumPosts(limit: $limit, offset: $offset, tags: $tags, searchQuery: $searchQuery) {\n      nodes {\n        id\n        title\n        content\n        tags\n        views\n        isPinned\n        isClosed\n        createdAt\n        upvoteCount\n        hasUpvoted\n        user {\n          ...UserSummary\n        }\n        commentCount\n      }\n      pageInfo {\n        hasNextPage\n        hasPreviousPage\n        totalCount\n        currentPage\n        totalPages\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ForumPost($id: ID!) {\n    forumPost(id: $id) {\n      id\n      title\n      content\n      tags\n      views\n      isPinned\n      isClosed\n      createdAt\n      updatedAt\n      commentCount\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n        bio\n        role\n        createdAt\n      }\n      comments(limit: 100) {\n        id\n        content\n        createdAt\n        upvoteCount\n        hasUpvoted\n        user {\n          ...UserSummary\n        }\n        parent {\n          id\n        }\n        replies {\n          id\n          content\n          createdAt\n          upvoteCount\n          hasUpvoted\n          user {\n            ...UserSummary\n          }\n        }\n      }\n    }\n  }\n"): (typeof documents)["\n  query ForumPost($id: ID!) {\n    forumPost(id: $id) {\n      id\n      title\n      content\n      tags\n      views\n      isPinned\n      isClosed\n      createdAt\n      updatedAt\n      commentCount\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n        bio\n        role\n        createdAt\n      }\n      comments(limit: 100) {\n        id\n        content\n        createdAt\n        upvoteCount\n        hasUpvoted\n        user {\n          ...UserSummary\n        }\n        parent {\n          id\n        }\n        replies {\n          id\n          content\n          createdAt\n          upvoteCount\n          hasUpvoted\n          user {\n            ...UserSummary\n          }\n        }\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query ForumUserProfile($id: ID!) {\n    user(id: $id) {\n      id\n      name\n      image\n      bio\n      role\n      createdAt\n      worksheetCount\n      forumPosts(limit: 50) {\n        id\n        title\n        tags\n        createdAt\n        upvoteCount\n        views\n      }\n    }\n  }\n"): (typeof documents)["\n  query ForumUserProfile($id: ID!) {\n    user(id: $id) {\n      id\n      name\n      image\n      bio\n      role\n      createdAt\n      worksheetCount\n      forumPosts(limit: 50) {\n        id\n        title\n        tags\n        createdAt\n        upvoteCount\n        views\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateForumPost($input: CreateForumPostInput!) {\n    createForumPost(input: $input) {\n      id\n      title\n      content\n      tags\n      views\n      isPinned\n      isClosed\n      createdAt\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n      }\n    }\n  }\n"): (typeof documents)["\n  mutation CreateForumPost($input: CreateForumPostInput!) {\n    createForumPost(input: $input) {\n      id\n      title\n      content\n      tags\n      views\n      isPinned\n      isClosed\n      createdAt\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteForumPost($id: ID!) {\n    deleteForumPost(id: $id)\n  }\n"): (typeof documents)["\n  mutation DeleteForumPost($id: ID!) {\n    deleteForumPost(id: $id)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ToggleUpvote($targetId: ID!, $targetType: UpvoteTargetType!) {\n    toggleUpvote(targetId: $targetId, targetType: $targetType) {\n      upvoted\n      upvoteCount\n    }\n  }\n"): (typeof documents)["\n  mutation ToggleUpvote($targetId: ID!, $targetType: UpvoteTargetType!) {\n    toggleUpvote(targetId: $targetId, targetType: $targetType) {\n      upvoted\n      upvoteCount\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateComment($input: CreateCommentInput!) {\n    createComment(input: $input) {\n      id\n      content\n      createdAt\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n      }\n      parent {\n        id\n      }\n      replies {\n        id\n      }\n    }\n  }\n"): (typeof documents)["\n  mutation CreateComment($input: CreateCommentInput!) {\n    createComment(input: $input) {\n      id\n      content\n      createdAt\n      upvoteCount\n      hasUpvoted\n      user {\n        ...UserSummary\n      }\n      parent {\n        id\n      }\n      replies {\n        id\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteComment($id: ID!) {\n    deleteComment(id: $id)\n  }\n"): (typeof documents)["\n  mutation DeleteComment($id: ID!) {\n    deleteComment(id: $id)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment UserSummary on User {\n    id\n    name\n    image\n  }\n"): (typeof documents)["\n  fragment UserSummary on User {\n    id\n    name\n    image\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment PublicUserSummary on PublicUser {\n    id\n    name\n    image\n  }\n"): (typeof documents)["\n  fragment PublicUserSummary on PublicUser {\n    id\n    name\n    image\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateProfile($input: UpdateProfileInput!) {\n    updateProfile(input: $input) {\n      id\n      name\n      bio\n      image\n      updatedAt\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateProfile($input: UpdateProfileInput!) {\n    updateProfile(input: $input) {\n      id\n      name\n      bio\n      image\n      updatedAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query GpuLabWorksheets($limit: Int = 24, $offset: Int = 0) {\n    publicWorksheets(limit: $limit, offset: $offset) {\n      nodes {\n        id\n        title\n        description\n        views\n        updatedAt\n        content\n        user {\n          ...UserSummary\n        }\n      }\n      pageInfo {\n        totalCount\n      }\n    }\n  }\n"): (typeof documents)["\n  query GpuLabWorksheets($limit: Int = 24, $offset: Int = 0) {\n    publicWorksheets(limit: $limit, offset: $offset) {\n      nodes {\n        id\n        title\n        description\n        views\n        updatedAt\n        content\n        user {\n          ...UserSummary\n        }\n      }\n      pageInfo {\n        totalCount\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SaveCalculation($input: SaveCalculationInput!) {\n    saveCalculation(input: $input) {\n      id\n      expression\n      result\n      timestamp\n    }\n  }\n"): (typeof documents)["\n  mutation SaveCalculation($input: SaveCalculationInput!) {\n    saveCalculation(input: $input) {\n      id\n      expression\n      result\n      timestamp\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ShareCalculation(\n    $latex: String!\n    $expression: String!\n    $title: String\n    $description: String\n    $result: String\n  ) {\n    shareCalculation(\n      latex: $latex\n      expression: $expression\n      title: $title\n      description: $description\n      result: $result\n    ) {\n      id\n      shortCode\n      latex\n      expression\n      title\n      description\n      result\n      createdAt\n    }\n  }\n"): (typeof documents)["\n  mutation ShareCalculation(\n    $latex: String!\n    $expression: String!\n    $title: String\n    $description: String\n    $result: String\n  ) {\n    shareCalculation(\n      latex: $latex\n      expression: $expression\n      title: $title\n      description: $description\n      result: $result\n    ) {\n      id\n      shortCode\n      latex\n      expression\n      title\n      description\n      result\n      createdAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query SharedCalculation($shortCode: String!) {\n    sharedCalculation(shortCode: $shortCode) {\n      id\n      shortCode\n      latex\n      expression\n      title\n      description\n      result\n      createdAt\n      expiresAt\n      user {\n        ...PublicUserSummary\n      }\n    }\n  }\n"): (typeof documents)["\n  query SharedCalculation($shortCode: String!) {\n    sharedCalculation(shortCode: $shortCode) {\n      id\n      shortCode\n      latex\n      expression\n      title\n      description\n      result\n      createdAt\n      expiresAt\n      user {\n        ...PublicUserSummary\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query DashboardRecentActivity($userId: ID!) {\n    calculationHistory(limit: 10, offset: 0) {\n      id\n      expression\n      result\n      timestamp\n    }\n    worksheets(limit: 10, offset: 0, userId: $userId) {\n      nodes {\n        id\n        title\n        description\n        visibility\n        updatedAt\n        createdAt\n      }\n      pageInfo {\n        totalCount\n        currentPage\n        totalPages\n        hasNextPage\n        hasPreviousPage\n      }\n    }\n  }\n"): (typeof documents)["\n  query DashboardRecentActivity($userId: ID!) {\n    calculationHistory(limit: 10, offset: 0) {\n      id\n      expression\n      result\n      timestamp\n    }\n    worksheets(limit: 10, offset: 0, userId: $userId) {\n      nodes {\n        id\n        title\n        description\n        visibility\n        updatedAt\n        createdAt\n      }\n      pageInfo {\n        totalCount\n        currentPage\n        totalPages\n        hasNextPage\n        hasPreviousPage\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query UserProfile($userId: ID!) {\n    userProfile(userId: $userId) {\n      user {\n        id\n        name\n        image\n        bio\n        role\n        createdAt\n      }\n      progress {\n        id\n        problemsSolved\n        totalPoints\n        streak\n        longestStreak\n        level\n        experience\n        lastActive\n      }\n      recentAchievements {\n        id\n        name\n        description\n        type\n        icon\n        points\n        badgeUrl\n        earnedAt\n      }\n      worksheetCount\n      forumPostCount\n      calculationCount\n    }\n  }\n"): (typeof documents)["\n  query UserProfile($userId: ID!) {\n    userProfile(userId: $userId) {\n      user {\n        id\n        name\n        image\n        bio\n        role\n        createdAt\n      }\n      progress {\n        id\n        problemsSolved\n        totalPoints\n        streak\n        longestStreak\n        level\n        experience\n        lastActive\n      }\n      recentAchievements {\n        id\n        name\n        description\n        type\n        icon\n        points\n        badgeUrl\n        earnedAt\n      }\n      worksheetCount\n      forumPostCount\n      calculationCount\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query UserActivity($userId: ID!, $days: Int) {\n    userActivity(userId: $userId, days: $days) {\n      date\n      count\n    }\n  }\n"): (typeof documents)["\n  query UserActivity($userId: ID!, $days: Int) {\n    userActivity(userId: $userId, days: $days) {\n      date\n      count\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query UserAnalytics($userId: ID!) {\n    userAnalytics(userId: $userId) {\n      topicMastery {\n        topic\n        mastery\n        problemsSolved\n      }\n      accuracyTrend {\n        date\n        accuracy\n      }\n      practiceHistory {\n        id\n        topic\n        score\n        accuracy\n        totalTime\n        completedAt\n      }\n      streakHistory {\n        date\n        streak\n      }\n    }\n  }\n"): (typeof documents)["\n  query UserAnalytics($userId: ID!) {\n    userAnalytics(userId: $userId) {\n      topicMastery {\n        topic\n        mastery\n        problemsSolved\n      }\n      accuracyTrend {\n        date\n        accuracy\n      }\n      practiceHistory {\n        id\n        topic\n        score\n        accuracy\n        totalTime\n        completedAt\n      }\n      streakHistory {\n        date\n        streak\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query WorksheetSync($worksheetId: ID!) {\n    worksheet(id: $worksheetId) {\n      id\n      title\n      content\n      updatedAt\n    }\n  }\n"): (typeof documents)["\n  query WorksheetSync($worksheetId: ID!) {\n    worksheet(id: $worksheetId) {\n      id\n      title\n      content\n      updatedAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  subscription WorksheetUpdated($worksheetId: ID!) {\n    worksheetUpdated(worksheetId: $worksheetId) {\n      id\n      title\n      content\n      version\n      updatedAt\n    }\n  }\n"): (typeof documents)["\n  subscription WorksheetUpdated($worksheetId: ID!) {\n    worksheetUpdated(worksheetId: $worksheetId) {\n      id\n      title\n      content\n      version\n      updatedAt\n    }\n  }\n"];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> = TDocumentNode extends DocumentNode<  infer TType,  any>  ? TType  : never;