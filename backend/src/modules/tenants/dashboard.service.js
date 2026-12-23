import Appointment from "../../models/Appointment.js";
import Branch from "../../models/Branch.js";
import Consultation from "../../models/Consultation.js";
import Doctor from "../../models/Doctor.js";
import FollowUp from "../../models/FollowUp.js";
import Invoice from "../../models/Invoice.js";
import Patient from "../../models/Patient.js";
import AppointmentRequest from "../../models/AppointmentRequest.js";
import { addDaysToDateKey, dateKeyInTimezone, endOfDayExclusiveInTimezone, startOfDayInTimezone } from "../../utils/timezone.js";

const DAY_MS = 86400000;

function parseDate(value, label) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const error = new Error(`${label} must use YYYY-MM-DD format.`);
    error.status = 400;
    throw error;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    const error = new Error(`${label} is not a valid date.`);
    error.status = 400;
    throw error;
  }
  return date;
}

function dailySeries(start, end, rows, valueField = "value") {
  const values = new Map(rows.map((item) => [item._id, item[valueField]]));
  const result = [];
  for (let date = new Date(start); date <= end; date = new Date(date.getTime() + DAY_MS)) {
    const key = date.toISOString().slice(0, 10);
    result.push({ date: key, value: values.get(key) || 0 });
  }
  return result;
}

function invoicePaymentStages(scope) {
  return [
    { $match: scope },
    {
      $project: {
        tenantId: 1,
        invoiceId: 1,
        patientId: 1,
        payments: {
          $cond: [
            { $gt: [{ $size: { $ifNull: ["$payments", []] } }, 0] },
            "$payments",
            {
              $cond: [
                { $and: [{ $gt: [{ $ifNull: ["$paidAmount", 0] }, 0] }, { $ne: ["$paymentDate", null] }] },
                [{ amount: "$paidAmount", method: "$paymentMethod", status: "paid", paidAt: "$paymentDate" }],
                [],
              ],
            },
          ],
        },
      },
    },
    { $unwind: "$payments" },
    { $match: { "payments.status": { $in: ["paid", "refunded"] } } },
  ];
}

export async function getClinicDashboard({
  tenantId,
  branchId,
  from,
  to,
  expandSchedule = false,
  expandPatients = false,
}) {
  const branch = await Branch.findOne({ _id: branchId, tenantId, status: "active" })
    .select("name currency timezone tenantId")
    .lean();
  if (!branch) {
    const error = new Error("No active clinic branch is configured.");
    error.status = 503;
    throw error;
  }

  const timezone = branch.timezone || "UTC";
  const todayKey = dateKeyInTimezone(new Date(), timezone);
  const endKey = to || todayKey;
  const startKey = from || addDaysToDateKey(endKey, -29);
  const endDay = parseDate(endKey, "End date");
  const startDay = parseDate(startKey, "Start date");
  if (startDay > endDay) {
    const error = new Error("Start date must be on or before end date.");
    error.status = 400;
    throw error;
  }
  if (endDay.getTime() - startDay.getTime() > 365 * DAY_MS) {
    const error = new Error("Dashboard date range cannot exceed 366 days.");
    error.status = 400;
    throw error;
  }

  const todayStart = startOfDayInTimezone(todayKey, timezone);
  const tomorrow = endOfDayExclusiveInTimezone(todayKey, timezone);
  const todayDateOnlyStart = new Date(`${todayKey}T00:00:00.000Z`);
  const tomorrowDateOnlyStart = new Date(`${addDaysToDateKey(todayKey, 1)}T00:00:00.000Z`);
  const rangeStart = startOfDayInTimezone(startKey, timezone);
  const rangeEnd = endOfDayExclusiveInTimezone(endKey, timezone);
  const rangeDateOnlyStart = new Date(`${startKey}T00:00:00.000Z`);
  const rangeDateOnlyEnd = new Date(`${addDaysToDateKey(endKey, 1)}T00:00:00.000Z`);
  const scheduleLimit = expandSchedule ? 100 : 4;
  const recentPatientsLimit = expandPatients ? 100 : 4;
  const scope = { tenantId: branch.tenantId, branchId: branch._id };
  const [
    totalPatients,
    activePatients,
    totalDoctors,
    todaysAppointmentsCount,
    upcomingAppointments,
    completedAppointments,
    cancelledAppointments,
    completedConsultations,
    pendingRows,
    todayPaymentRows,
    revenueRows,
    recentPayments,
    patientGrowthRows,
    appointmentRows,
    appointmentRequestRows,
    recentPatients,
    todaysAppointments,
    todaysAppointmentRequests,
    upcomingFollowUps,
    upcomingFollowUpAppointments,
    todayFollowUps,
  ] = await Promise.all([
    Patient.countDocuments(scope),
    Patient.countDocuments({ ...scope, status: "active" }),
    Doctor.countDocuments({ ...scope, status: "active" }),
    Appointment.countDocuments({ ...scope, appointmentDate: { $gte: todayStart, $lt: tomorrow }, status: { $ne: "cancelled" } }),
    Appointment.countDocuments({ ...scope, appointmentDate: { $gte: tomorrow }, status: { $nin: ["cancelled", "completed", "no-show"] } }),
    Appointment.countDocuments({ ...scope, appointmentDate: { $gte: todayStart, $lt: tomorrow }, status: "completed" }),
    Appointment.countDocuments({ ...scope, appointmentDate: { $gte: rangeStart, $lt: rangeEnd }, status: "cancelled" }),
    Consultation.countDocuments({ ...scope, consultationDate: { $gte: todayStart, $lt: tomorrow }, status: "completed" }),
    Invoice.aggregate([
      { $match: { ...scope, status: { $nin: ["paid", "refunded", "cancelled"] } } },
      { $group: { _id: null, amount: { $sum: { $max: [0, { $subtract: ["$totalAmount", "$paidAmount"] }] } } } },
    ]),
    Invoice.aggregate([
      ...invoicePaymentStages(scope),
      { $match: { "payments.paidAt": { $gte: todayStart, $lt: tomorrow } } },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                amount: { $sum: { $cond: [{ $eq: ["$payments.status", "paid"] }, "$payments.amount", { $multiply: ["$payments.amount", -1] }] } },
                count: { $sum: 1 },
              },
            },
          ],
          transactions: [
            { $sort: { "payments.paidAt": -1, "payments._id": -1 } },
            { $limit: 6 },
            {
              $lookup: {
                from: Patient.collection.name,
                let: { paymentPatientId: "$patientId", paymentTenantId: "$tenantId" },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          { $eq: ["$_id", "$$paymentPatientId"] },
                          { $eq: ["$tenantId", "$$paymentTenantId"] },
                        ],
                      },
                    },
                  },
                  { $project: { name: 1 } },
                ],
                as: "patient",
              },
            },
            {
              $project: {
                _id: 0,
                id: {
                  $ifNull: [
                    { $toString: "$payments._id" },
                    { $concat: ["$invoiceId", "-", { $toString: "$payments.paidAt" }] },
                  ],
                },
                invoiceId: 1,
                patientName: { $ifNull: [{ $arrayElemAt: ["$patient.name", 0] }, ""] },
                amount: "$payments.amount",
                method: "$payments.method",
                status: "$payments.status",
                paidAt: "$payments.paidAt",
              },
            },
          ],
        },
      },
      {
        $project: {
          amount: { $ifNull: [{ $arrayElemAt: ["$summary.amount", 0] }, 0] },
          count: { $ifNull: [{ $arrayElemAt: ["$summary.count", 0] }, 0] },
          transactions: 1,
        },
      },
    ]),
    Invoice.aggregate([
      ...invoicePaymentStages(scope),
      { $match: { "payments.paidAt": { $gte: rangeStart, $lt: rangeEnd } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$payments.paidAt", timezone } },
          value: { $sum: { $cond: [{ $eq: ["$payments.status", "paid"] }, "$payments.amount", { $multiply: ["$payments.amount", -1] }] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Invoice.aggregate([
      ...invoicePaymentStages(scope),
      { $sort: { "payments.paidAt": -1, "payments._id": -1 } },
      { $limit: 8 },
      {
        $lookup: {
          from: Patient.collection.name,
          let: { paymentPatientId: "$patientId", paymentTenantId: "$tenantId" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$_id", "$$paymentPatientId"] },
                    { $eq: ["$tenantId", "$$paymentTenantId"] },
                  ],
                },
              },
            },
            { $project: { name: 1 } },
          ],
          as: "patient",
        },
      },
      {
        $project: {
          _id: 0,
          id: { $toString: "$payments._id" },
          invoiceId: 1,
          patientName: { $ifNull: [{ $arrayElemAt: ["$patient.name", 0] }, ""] },
          amount: "$payments.amount",
          method: "$payments.method",
          status: "$payments.status",
          paidAt: "$payments.paidAt",
        },
      },
    ]),
    Patient.aggregate([
      { $match: { ...scope, createdAt: { $gte: rangeStart, $lt: rangeEnd } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone } }, value: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Appointment.aggregate([
      { $match: { ...scope, appointmentDate: { $gte: rangeStart, $lt: rangeEnd } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$appointmentDate", timezone } }, appointments: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    AppointmentRequest.aggregate([
      {
        $match: {
          ...scope,
          $or: [
            { preferredDate: { $gte: rangeDateOnlyStart, $lt: rangeDateOnlyEnd } },
            {
              $or: [{ preferredDate: { $exists: false } }, { preferredDate: null }],
              createdAt: { $gte: rangeStart, $lt: rangeEnd },
            },
          ],
        },
      },
      {
        $group: {
          _id: {
            $cond: [
              { $ifNull: ["$preferredDate", false] },
              { $dateToString: { format: "%Y-%m-%d", date: "$preferredDate", timezone: "UTC" } },
              { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone } },
            ],
          },
          websiteRequests: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Patient.find({ ...scope, createdAt: { $gte: rangeStart, $lt: rangeEnd } }).select("patientId name phone createdAt").sort({ createdAt: -1 }).limit(recentPatientsLimit).lean(),
    Appointment.find({ ...scope, appointmentDate: { $gte: todayStart, $lt: tomorrow } })
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name" })
      .sort({ startTime: 1 })
      .limit(scheduleLimit)
      .lean(),
    AppointmentRequest.find({
      ...scope,
      $or: [
        {
          preferredDate: {
            $gte: new Date(`${todayKey}T00:00:00.000Z`),
            $lt: new Date(`${addDaysToDateKey(todayKey, 1)}T00:00:00.000Z`),
          },
        },
        {
          $or: [{ preferredDate: { $exists: false } }, { preferredDate: null }],
          createdAt: { $gte: todayStart, $lt: tomorrow },
        },
      ],
    })
      .sort({ createdAt: 1 })
      .limit(scheduleLimit)
      .lean(),
    FollowUp.find({ ...scope, status: "scheduled", followUpDate: { $gte: todayDateOnlyStart } })
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name" })
      .sort({ followUpDate: 1 })
      .limit(10)
      .lean(),
    Appointment.find({
      ...scope,
      appointmentType: "follow-up",
      appointmentDate: { $gte: todayStart },
      status: { $nin: ["cancelled", "completed", "no-show"] },
    })
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name" })
      .sort({ appointmentDate: 1, startTime: 1 })
      .limit(10)
      .lean(),
    FollowUp.countDocuments({ ...scope, status: "scheduled", followUpDate: { $gte: todayDateOnlyStart, $lt: tomorrowDateOnlyStart } }),
  ]);

  const appointmentRequestCounts = new Map(appointmentRequestRows.map((item) => [item._id, item.websiteRequests]));
  const linkedFollowUpAppointments = new Set(
    upcomingFollowUps.map((item) => item.appointmentId?.toString()).filter(Boolean),
  );
  const upcomingFollowUpItems = [
    ...upcomingFollowUps.map((item) => ({
      id: `follow-up-${item._id.toString()}`,
      followUpDate: item.followUpDate,
      patientName: item.patientId?.name || "",
      patientId: item.patientId?.patientId || "",
      phone: item.patientId?.phone || "",
      doctorName: item.doctorId?.name || "",
      notes: item.notes || "",
      status: item.status,
    })),
    ...upcomingFollowUpAppointments
      .filter((item) => !linkedFollowUpAppointments.has(item._id.toString()))
      .map((item) => ({
        id: `appointment-${item._id.toString()}`,
        followUpDate: item.appointmentDate,
        patientName: item.patientId?.name || "",
        patientId: item.patientId?.patientId || "",
        phone: item.patientId?.phone || "",
        doctorName: item.doctorId?.name || "",
        startTime: item.startTime || "",
        endTime: item.endTime || "",
        notes: item.reasonForVisit || "",
        status: item.status,
      })),
  ].sort((a, b) => new Date(a.followUpDate) - new Date(b.followUpDate)).slice(0, 10);

  const appointmentStats = dailySeries(startDay, endDay, appointmentRows, "appointments").map((item) => ({
    date: item.date,
    appointments: item.value,
    websiteRequests: appointmentRequestCounts.get(item.date) || 0,
    label: new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${item.date}T00:00:00.000Z`)),
  }));

  return {
    filters: {
      from: startDay.toISOString().slice(0, 10),
      to: endDay.toISOString().slice(0, 10),
      branchId,
    },
    branches: [{ id: branchId.toString(), name: branch.name, isPrimary: true, currency: branch.currency }],
    currency: branch.currency || "INR",
    kpis: {
      totalPatients,
      activePatients,
      todaysAppointments: todaysAppointmentsCount,
      upcomingAppointments,
      completedAppointments,
      completedConsultations,
      cancelledAppointments,
      pendingPayments: pendingRows[0]?.amount || 0,
      totalDoctors,
      availableDoctors: totalDoctors,
      todayRevenue: todayPaymentRows[0]?.amount || 0,
      todayPaymentCount: todayPaymentRows[0]?.count || 0,
      todayFollowUps,
    },
    revenue: {
      current: dailySeries(startDay, endDay, revenueRows),
      currentTotal: revenueRows.reduce((total, item) => total + item.value, 0),
    },
    recentPayments,
    todayPayments: todayPaymentRows[0]?.transactions || [],
    patientGrowth: dailySeries(startDay, endDay, patientGrowthRows),
    appointmentStats,
    todaysScheduleHasMore: !expandSchedule
      && todaysAppointments.length + todaysAppointmentRequests.length > 3,
    recentPatientsHasMore: !expandPatients && recentPatients.length > 3,
    recentPatients: recentPatients.map((patient) => ({ ...patient, id: patient._id.toString() })),
    todaysAppointments: todaysAppointments.map((item) => ({
      ...item,
      id: item._id.toString(),
      patientName: item.patientId?.name || "",
      patientId: item.patientId?.patientId || "",
      doctorName: item.doctorId?.name || "",
    })),
    todaysAppointmentRequests: todaysAppointmentRequests.map((item) => ({
      id: item._id.toString(),
      requestCode: item.requestCode,
      patientName: item.name,
      phone: item.phone,
      appointmentType: item.appointmentType,
      preferredDate: item.preferredDate || null,
      preferredPeriod: item.preferredPeriod || "",
      status: item.status,
      createdAt: item.createdAt,
    })),
    upcomingFollowUps: upcomingFollowUpItems,
  };
}
