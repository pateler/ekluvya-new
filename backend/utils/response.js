export const sendResponse = (res, statusCode, message, response = {}, errMsg = {}) => {
  const error = statusCode !== 200 && statusCode !== 201;

  if (statusCode >= 500 && errMsg) {
    console.error(errMsg);
  }

  return res.status(statusCode).json({
    statusCode,
    message,
    status: error ? "error" : "success",
    response,
    error,
  });
};

export const responseHandler = (data, count, page, pages) => ({
  data,
  total: count,
  recordsPerPage: data.length,
  currentPage: page || 1,
  totalPages: pages,
  previous: page > 1 ? page - 1 : null,
  next: page <= pages - 1 ? page + 1 : null,
});
