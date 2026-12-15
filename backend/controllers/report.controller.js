import {
  buildAllUsersReportCsv,
  getAllUsersOttUsageReports,
  getSchoolOttUsageReports,
} from "../services/report.service.js";
import { sendResponse } from "../utils/response.js";

const schoolOttUsageReport = async (req, res) => {
  try {
    const report = await getSchoolOttUsageReports(req.query);
    const message = report.total ? 'School OTT usage reports fetched' : 'Record not found';

    return sendResponse(res, 200, message, report);
  } catch (error) {
    return sendResponse(
      res,
      error.statusCode || 500,
      error.statusCode ? error.message : 'Something went wrong',
      {},
      error
    );
  }
};

const allUsersOttUsageReport = async (req, res) => {
  try {
    const report = await getAllUsersOttUsageReports(req.query);
    const message = report.total ? 'Users OTT usage reports fetched' : 'Record not found';

    return sendResponse(res, 200, message, report);
  } catch (error) {
    return sendResponse(
      res,
      error.statusCode || 500,
      error.statusCode ? error.message : 'Something went wrong',
      {},
      error
    );
  }
};

const allUsersOttUsageReportExport = async (req, res) => {
  try {
    const { csv } = await buildAllUsersReportCsv(req.query);
    const timestamp = new Date().toISOString().slice(0, 10);

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="total-users-report-${timestamp}.csv"`,
    );

    return res.status(200).send(csv);
  } catch (error) {
    return sendResponse(
      res,
      error.statusCode || 500,
      error.statusCode ? error.message : 'Something went wrong',
      {},
      error
    );
  }
};

export {
  allUsersOttUsageReport,
  allUsersOttUsageReportExport,
  schoolOttUsageReport,
};
