import User from "../models/User.js";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";
import WatchDurationHistoryStudio from "../models/WatchDurationHistoryStudio.js";
import { responseHandler } from "../utils/response.js";
import { ROLE, roleFilter } from "../lib/roles.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const escapeRegExp = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parsePositiveInt = (value, fallback) => {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const parseDateRange = ({ from, to }) => {
  if (!from && !to) {
    return null;
  }

  if (!from || !to) {
    const error = new Error(
      "Both from and to dates are required for date range filtering.",
    );
    error.statusCode = 422;
    throw error;
  }

  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T23:59:59.999Z`);

  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    const error = new Error("Invalid date range. Use YYYY-MM-DD for from and to.");
    error.statusCode = 422;
    throw error;
  }

  if (fromDate > toDate) {
    const error = new Error("from date cannot be greater than to date.");
    error.statusCode = 422;
    throw error;
  }

  return { fromDate, toDate };
};

const formatDate = (value) => {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const formatDateOnly = (value) => {
  const formatted = formatDate(value);
  return formatted ? formatted.slice(0, 10) : null;
};

const formatDateTimeIST = (value) => {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);
};

const formatDuration = (secondsValue) => {
  const totalSeconds = Math.max(0, Math.round(Number(secondsValue) || 0));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return {
    totalSeconds,
    minutes,
    seconds,
    formatted: `${minutes}m ${seconds}s`,
  };
};

const normalizeSubscriptionStatus = (value) => {
  const normalized = String(value || "all").toLowerCase();
  return ["active", "inactive", "expired", "all"].includes(normalized)
    ? normalized
    : "all";
};

const buildSubscriptionSummary = (subscription) => {
  if (!subscription) {
    return {
      name: null,
      startDate: null,
      endDate: null,
      price: null,
      currency: null,
    };
  }

  return {
    name: subscription.name || null,
    startDate: formatDate(subscription.start_date),
    endDate: formatDate(subscription.end_date),
    price: subscription.price ?? null,
    currency: subscription.currency || subscription.currency_type || null,
  };
};

const normalizeUserType = (value) =>
  String(value || "").trim().toLowerCase() === "b2b" ? "b2b" : "b2c";

const buildUserMatch = ({ school_code, school_name, user_type }, options = {}) => {
  const conditions = [];

  // Student accounts only: teachers, parents and admins are not report subjects.
  // Accounts with no role stored count as students (lib/roles.js).
  conditions.push(roleFilter(ROLE.STUDENT));

  if (options.includeArchived !== true) {
    conditions.push({
      $or: [
        { is_archived: { $exists: false } },
        { is_archived: { $in: [null, 0, false] } },
      ],
    });
  }

  if (user_type) {
    const normalizedUserType = normalizeUserType(user_type);
    if (normalizedUserType === "b2b") {
      conditions.push({ user_type: "b2b" });
    } else {
      conditions.push({
        $or: [
          { user_type: "b2c" },
          { user_type: { $exists: false } },
          { user_type: { $in: [null, ""] } },
        ],
      });
    }
  }

  if (school_code) {
    conditions.push({
      school_code: new RegExp(`^${escapeRegExp(school_code.trim())}$`, "i"),
    });
  }

  if (school_name) {
    conditions.push({
      school_name: new RegExp(`^${escapeRegExp(school_name.trim())}$`, "i"),
    });
  }

  return conditions.length ? { $and: conditions } : {};
};

const buildSearchMatch = (search) => {
  const term = String(search || "").trim();

  if (!term) {
    return null;
  }

  const regex = new RegExp(escapeRegExp(term), "i");

  return {
    $or: [
      { username: regex },
      { first_name: regex },
      { last_name: regex },
    ],
  };
};

const buildWatchDateMatch = (dateRange) => {
  if (!dateRange) {
    return {};
  }

  return {
    $or: [
      {
        updated_at: {
          $gte: dateRange.fromDate,
          $lte: dateRange.toDate,
        },
      },
      {
        created_at: {
          $gte: dateRange.fromDate,
          $lte: dateRange.toDate,
        },
      },
    ],
  };
};

const buildWatchDurationValue = () => ({
  $convert: {
    input: "$watched_duration",
    to: "double",
    onError: 0,
    onNull: 0,
  },
});

const buildLastLoginMatch = (dateRange) => {
  if (!dateRange) {
    return null;
  }

  return {
    $or: [
      {
        lastLogin: {
          $gte: dateRange.fromDate,
          $lte: dateRange.toDate,
        },
      },
      {
        last_login: {
          $gte: dateRange.fromDate,
          $lte: dateRange.toDate,
        },
      },
    ],
  };
};

const getSort = ({ sortKey, sortBy }) => {
  const sortFields = {
    user_id: "_id",
    user_name: "first_name",
    first_name: "first_name",
    school_code: "school_code",
    school_name: "school_name",
    last_login: "lastLogin",
    lastLoginDate: "lastLogin",
    login_count: "loginCount",
  };

  const field = sortFields[sortKey] || "lastLogin";
  const direction = String(sortBy || "DESC").toUpperCase() === "ASC" ? 1 : -1;

  return { [field]: direction, _id: 1 };
};

const getSchoolOttUsageReports = async (query, options = {}) => {
  const requireSchoolFilter = options.requireSchoolFilter !== false;

  if (requireSchoolFilter && !query.school_code && !query.school_name) {
    const error = new Error("school_code or school_name is required.");
    error.statusCode = 422;
    throw error;
  }

  const page = parsePositiveInt(query.page, DEFAULT_PAGE);
  const exportAll = options.exportAll === true;
  const limit = exportAll
    ? null
    : Math.min(parsePositiveInt(query.limit, DEFAULT_LIMIT), MAX_LIMIT);
  const skip = (page - 1) * (limit || DEFAULT_LIMIT);
  const dateRange = parseDateRange(query);
  const subscriptionStatus = normalizeSubscriptionStatus(
    query.subscription_status,
  );
  const userMatch = buildUserMatch(query, {
    includeArchived: options.includeArchived === true,
  });
  const excludeSchoolCodeUsers = options.excludeSchoolCodeUsers !== false;
  const sort = getSort(query);
  const now = new Date();
  const searchMatch = buildSearchMatch(query.search);

  const watchMatch = buildWatchDateMatch(dateRange);
  const lastLoginMatch = buildLastLoginMatch(dateRange);

  const subscriptionCollection = UserSubscriptionTransaction.collection.name;
  const watchCollection = WatchDurationHistoryStudio.collection.name;

  const pipeline = [
    { $match: userMatch },
    ...(excludeSchoolCodeUsers
      ? [
          {
            $match: {
              $or: [
                { school_code: { $in: [null, ""] } },
                {
                  $expr: {
                    $ne: [
                      { $toLower: { $ifNull: ["$username", ""] } },
                      { $toLower: { $ifNull: ["$school_code", ""] } },
                    ],
                  },
                },
              ],
            },
          },
        ]
      : []),
    ...(searchMatch ? [{ $match: searchMatch }] : []),
    {
      $lookup: {
        from: subscriptionCollection,
        let: { userId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$user_id", "$$userId"],
              },
            },
          },
          {
            $sort: {
              end_date: -1,
              created_at: -1,
            },
          },
          { $limit: 1 },
          {
            $project: {
              subscription_id: 1,
              start_date: 1,
              end_date: 1,
              currency: 1,
              currency_type: 1,
              price: 1,
              name: 1,
            },
          },
        ],
        as: "latestSubscriptionRows",
      },
    },
    {
      $lookup: {
        from: watchCollection,
        let: { userId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$user_id", "$$userId"],
              },
              ...watchMatch,
            },
          },
          {
            $group: {
              _id: null,
              watchedMediaIds: {
                $addToSet: {
                  $cond: [
                    { $gt: [buildWatchDurationValue(), 0] },
                    "$media_id",
                    null,
                  ],
                },
              },
              totalWatchSessions: {
                $sum: {
                  $cond: [{ $gt: [buildWatchDurationValue(), 0] }, 1, 0],
                },
              },
              totalWatchTimeSeconds: {
                $sum: buildWatchDurationValue(),
              },
            },
          },
        ],
        as: "watchMetricsRows",
      },
    },
    {
      $addFields: {
        latestSubscription: {
          $ifNull: [{ $arrayElemAt: ["$latestSubscriptionRows", 0] }, null],
        },
        watchMetrics: {
          $ifNull: [{ $arrayElemAt: ["$watchMetricsRows", 0] }, null],
        },
      },
    },
    {
      $addFields: {
        subscriptionStatus: {
          $switch: {
            branches: [
              {
                case: {
                  $and: [
                    { $ne: ["$latestSubscription", null] },
                    { $lte: ["$latestSubscription.start_date", now] },
                    { $gte: ["$latestSubscription.end_date", now] },
                  ],
                },
                then: "active",
              },
              {
                case: {
                  $and: [
                    { $ne: ["$latestSubscription", null] },
                    { $lt: ["$latestSubscription.end_date", now] },
                  ],
                },
                then: "expired",
              },
            ],
            default: "inactive",
          },
        },
      },
    },
  ];

  if (lastLoginMatch) {
    pipeline.push({ $match: lastLoginMatch });
  }

  if (subscriptionStatus !== "all") {
    pipeline.push({ $match: { subscriptionStatus } });
  }

  pipeline.push({
    $facet: {
      data: [
        { $sort: sort },
        ...(exportAll ? [] : [{ $skip: skip }, { $limit: limit }]),
        {
          $project: {
            username: 1,
            first_name: 1,
            last_name: 1,
            email: 1,
            phone: 1,
            user_type: 1,
            school_code: 1,
            school_name: 1,
            school_address: 1,
            class: 1,
            section: 1,
            loginCount: 1,
            lastLogin: 1,
            last_login: 1,
            subscriptionStatus: 1,
            latestSubscription: 1,
            watchMetrics: 1,
          },
        },
      ],
      total: [{ $count: "count" }],
    },
  });

  const [aggregateResult] = await User.aggregate(pipeline);
  const users = aggregateResult?.data || [];
  const total = aggregateResult?.total?.[0]?.count || 0;
  const totalPages = exportAll ? 1 : Math.max(1, Math.ceil(total / limit));

  const reportData = users.map((user) => {
    const userName =
      [user.first_name, user.last_name].filter(Boolean).join(" ") ||
      user.username ||
      "";
    const lastLoginDate = user.lastLogin || user.last_login || null;
    const watchMetrics = user.watchMetrics || {};
    const videoIds = Array.isArray(watchMetrics.watchedMediaIds)
      ? watchMetrics.watchedMediaIds.filter(Boolean).map(String)
      : [];
    const watchTime = formatDuration(watchMetrics.totalWatchTimeSeconds || 0);
    const latestSubscription = buildSubscriptionSummary(user.latestSubscription);

    return {
      userId: user._id,
      userName,
      username: user.username || null,
      firstName: user.first_name || null,
      lastName: user.last_name || null,
      email: user.email || null,
      phone: user.phone || null,
      userType: normalizeUserType(user.user_type),
      schoolCode: user.school_code || null,
      schoolName: user.school_name || null,
      schoolAddress: user.school_address || null,
      class: user.class || user.class_name || user.grade || user.standard || null,
      section: user.section || user.section_name || user.division || null,
      totalLoginCount: user.loginCount || 0,
      lastLoginDate: formatDateTimeIST(lastLoginDate),
      totalVideosWatched: videoIds.length,
      totalWatchTime: watchTime,
      totalWatchTimeFormatted: watchTime.formatted,
      totalWatchSessions: watchMetrics.totalWatchSessions || 0,
      subscriptionStatus: user.subscriptionStatus || "inactive",
      latestSubscription,
    };
  });

  return responseHandler(reportData, total, page, totalPages);
};

const getAllUsersOttUsageReports = async (query) =>
  getSchoolOttUsageReports(query, {
    exportAll: true,
    excludeSchoolCodeUsers: false,
    includeArchived: true,
    requireSchoolFilter: false,
  });

const csvColumns = [
  { header: "Username", value: (row) => row.username },
  { header: "First Name", value: (row) => row.firstName },
  { header: "Last Name", value: (row) => row.lastName },
  { header: "Email", value: (row) => row.email },
  { header: "Phone", value: (row) => row.phone },
  { header: "User Type", value: (row) => row.userType },
  { header: "School Code", value: (row) => row.schoolCode },
  { header: "School Name", value: (row) => row.schoolName },
  { header: "School Address", value: (row) => row.schoolAddress },
  { header: "Class", value: (row) => row.class },
  { header: "Section", value: (row) => row.section },
  { header: "Login Count", value: (row) => row.totalLoginCount },
  { header: "Last Login", value: (row) => row.lastLoginDate },
  { header: "Subscription Status", value: (row) => row.subscriptionStatus },
  { header: "Subscription Name", value: (row) => row.latestSubscription?.name },
  {
    header: "Subscription Start",
    value: (row) => formatDateOnly(row.latestSubscription?.startDate),
  },
  {
    header: "Subscription End",
    value: (row) => formatDateOnly(row.latestSubscription?.endDate),
  },
  { header: "Subscription Price", value: (row) => row.latestSubscription?.price },
  {
    header: "Subscription Currency",
    value: (row) => row.latestSubscription?.currency,
  },
  { header: "Videos Watched", value: (row) => row.totalVideosWatched },
  { header: "Watch Sessions", value: (row) => row.totalWatchSessions },
  {
    header: "Watch Time Seconds",
    value: (row) => row.totalWatchTime?.totalSeconds,
  },
  { header: "Watch Time", value: (row) => row.totalWatchTimeFormatted },
];

const escapeCsvValue = (value) => {
  if (value === null || value === undefined) {
    return "";
  }

  const stringValue = String(value);
  if (/[",\r\n]/.test(stringValue)) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }

  return stringValue;
};

const buildCsv = (rows) => {
  const headerRow = csvColumns.map((column) => escapeCsvValue(column.header));
  const dataRows = rows.map((row) =>
    csvColumns.map((column) => escapeCsvValue(column.value(row))),
  );

  return [headerRow, ...dataRows].map((row) => row.join(",")).join("\r\n");
};

const buildAllUsersReportCsv = async (query) => {
  const report = await getAllUsersOttUsageReports(query);
  return { csv: buildCsv(report.data), total: report.total };
};

export {
  buildAllUsersReportCsv,
  getAllUsersOttUsageReports,
  getSchoolOttUsageReports,
};
