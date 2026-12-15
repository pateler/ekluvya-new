import { getCourseUsageReport, reportCsv, USER_COLUMNS } from "../services/courseUsageReport.service.js";

export const courseUsageReport = (exportType = null) => async (req, res) => {
  try {
    const report = await getCourseUsageReport(req.query, exportType === "users");
    if (!exportType) return res.json({ success: true, data: report });
    const rows = exportType === "summary" ? [report.summary] : report.users;
    const columns = exportType === "summary" ? Object.keys(report.summary) : USER_COLUMNS;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="ekluvya-course-${exportType}-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.send(reportCsv(rows, columns));
  } catch (error) {
    if (!error.statusCode) console.error("Course usage report failed:", error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : "Unable to generate course usage report" });
  }
};

