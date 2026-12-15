// utils/response.js
export const sendRsp = (res, statusCode, message, data = {}, error = null) => {
  const response = {
    statusCode,
    message,
    status: statusCode === 200 ? "success" : "error",
    response: data,
    error: error !== null,
  };

  if (error && process.env.NODE_ENV === "development") {
    response.debug = error.toString();
  }

  return res.status(statusCode).json(response);
};

export const responseHandler = (data, total, page, totalPages) => {
  return {
    data: Array.isArray(data) ? data : [data],
    total: total || 0,
    currentPage: page || 1,
    totalPages: totalPages || 1,
    recordsPerPage: Array.isArray(data) ? data.length : 1,
    next: page < totalPages ? page + 1 : null,
    previous: page > 1 ? page - 1 : null,
  };
};
