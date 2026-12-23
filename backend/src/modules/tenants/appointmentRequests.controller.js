import mongoose from "mongoose";
import AppointmentRequest from "../../models/AppointmentRequest.js";
import Patient from "../../models/Patient.js";

const requestStatuses = new Set(["pending", "contacted", "scheduled", "closed"]);

export async function listAppointmentRequests(request, response, next) {
  try {
    const { patientId } = request.query;
    const filter = {
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      ...(request.query.status && request.query.status !== "all" ? { status: request.query.status } : {}),
    };
    if (patientId) {
      const patient = await Patient.findOne({
        patientId,
        tenantId: request.auth.tenantId,
        branchId: request.auth.branchId,
      }).select("_id phone").lean();
      if (!patient) return response.status(200).json({ requests: [] });
      filter.$or = [
        { patientId: patient._id },
        { phone: patient.phone },
      ];
    }
    const requests = await AppointmentRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return response.status(200).json({
      requests: requests.map((item) => ({
        id: item._id.toString(),
        patientId: item.patientId?.toString() || "",
        requestCode: item.requestCode,
        name: item.name,
        phone: item.phone,
        email: item.email || "",
        appointmentType: item.appointmentType,
        preferredDate: item.preferredDate || null,
        preferredPeriod: item.preferredPeriod || "",
        status: item.status,
        createdAt: item.createdAt,
      })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateAppointmentRequestStatus(request, response, next) {
  try {
    if (!mongoose.isValidObjectId(request.params.requestId)) {
      return response.status(404).json({ message: "Appointment request not found." });
    }
    const status = request.body && typeof request.body.status === "string" ? request.body.status : "";
    if (!requestStatuses.has(status)) {
      return response.status(400).json({ message: "Choose a valid request status." });
    }
    const appointmentRequest = await AppointmentRequest.findOneAndUpdate(
      {
        _id: request.params.requestId,
        tenantId: request.auth.tenantId,
        branchId: request.auth.branchId,
      },
      { $set: { status } },
      { new: true, runValidators: true },
    ).lean();
    if (!appointmentRequest) return response.status(404).json({ message: "Appointment request not found." });
    return response.status(200).json({
      request: {
        id: appointmentRequest._id.toString(),
        requestCode: appointmentRequest.requestCode,
        status: appointmentRequest.status,
      },
    });
  } catch (error) {
    return next(error);
  }
}
