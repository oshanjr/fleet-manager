"use server";

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  ensureDefaultUsers,
  getSessionUser,
  setSessionCookie,
  clearSessionCookie,
  SessionUser,
} from "@/lib/auth";
import { ActionResult } from "@/types";

export async function loginAction(
  identifier: string,
  password: string
): Promise<ActionResult<SessionUser>> {
  try {
    await ensureDefaultUsers();
    const raw = (identifier || "").trim();
    if (!raw || !password) {
      return { success: false, error: "Enter your mobile number / email and password." };
    }

    if (raw.includes("@")) {
      const user = await prisma.user.findUnique({
        where: { email: raw.toLowerCase() },
      });

      if (!user) {
        return { success: false, error: "Invalid email or password." };
      }

      const isValid = await bcrypt.compare(password, user.passwordHash);
      if (!isValid) {
        return { success: false, error: "Invalid email or password." };
      }

      const sessionUser: SessionUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        userType: "ADMIN",
      };

      await setSessionCookie(sessionUser);
      return { success: true, data: sessionUser };
    }

    // Staff login via Mobile Number
    const normalizedPhone = raw.replace(/[\s\-()]/g, "");
    const staffCandidates = await prisma.employee.findMany({
      where: {
        isActive: true,
        passwordHash: { not: null },
      },
    });
    const emp = staffCandidates.find(
      (e) => (e.phone || "").replace(/[\s\-()]/g, "") === normalizedPhone
    );

    if (!emp || !emp.passwordHash) {
      return { success: false, error: "Invalid mobile number or password." };
    }

    const isValid = await bcrypt.compare(password, emp.passwordHash);
    if (!isValid) {
      return { success: false, error: "Invalid mobile number or password." };
    }

    const sessionUser: SessionUser = {
      id: emp.id,
      name: emp.name,
      email: emp.phone || "",
      role: "DISPATCH_SUPERVISOR",
      userType: "STAFF",
      employeeId: emp.id,
      assignedBusId: emp.busId,
      crewRole: emp.role,
    };

    await setSessionCookie(sessionUser);
    return { success: true, data: sessionUser };
  } catch (error: any) {
    console.error("Login failed:", error);
    return {
      success: false,
      error: error.message || "An error occurred during sign in.",
    };
  }
}

export async function logoutAction(): Promise<ActionResult<void>> {
  try {
    await clearSessionCookie();
    return { success: true, data: undefined };
  } catch (error: any) {
    return { success: false, error: error.message || "Logout failed." };
  }
}

export async function getCurrentUserAction(): Promise<SessionUser | null> {
  await ensureDefaultUsers();
  return getSessionUser();
}

/**
 * Seeds demo buses, route logs, and maintenance into MongoDB Atlas if empty
 */
export async function seedInitialDataAction(): Promise<ActionResult<string>> {
  try {
    const current = await getSessionUser();
    if (!current) return { success: false, error: "Not authenticated." };
    await ensureDefaultUsers();

    const busCount = await prisma.busVehicle.count();
    if (busCount === 0) {
      const b1 = await prisma.busVehicle.create({
        data: {
          registrationNumber: "NB-4012",
          routeName: "Express Route 100 (Metro - Coastal)",
          seatingCapacity: 54,
          isActive: true,
        },
      });

      const b2 = await prisma.busVehicle.create({
        data: {
          registrationNumber: "NB-4088",
          routeName: "Suburban Route 154 (City Center - Hills)",
          seatingCapacity: 48,
          isActive: true,
        },
      });

      const b3 = await prisma.busVehicle.create({
        data: {
          registrationNumber: "ND-1205",
          routeName: "Highway Route 02 (South Corridor)",
          seatingCapacity: 52,
          isActive: true,
        },
      });

      const b4 = await prisma.busVehicle.create({
        data: {
          registrationNumber: "WP-7729",
          routeName: "Feeder Route 255 (Airport Link)",
          seatingCapacity: 42,
          isActive: true,
        },
      });

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Create Route logs in LKR
      await prisma.dailyRouteLog.createMany({
        data: [
          {
            busId: b1.id,
            date: today,
            routeName: b1.routeName,
            morningCollection: 48000.0,
            eveningCollection: 54000.0,
            fuelCost: 22500.0,
            tollAndLineFees: 1200.0,
            conductorCommission: 4080.0,
            driverCommission: 5100.0,
          },
          {
            busId: b2.id,
            date: today,
            routeName: b2.routeName,
            morningCollection: 39000.0,
            eveningCollection: 43000.0,
            fuelCost: 18500.0,
            tollAndLineFees: 800.0,
            conductorCommission: 3280.0,
            driverCommission: 4100.0,
          },
        ],
      });

      // Create Maintenance in LKR
      await prisma.busMaintenanceLog.create({
        data: {
          busId: b3.id,
          date: today,
          serviceType: "Brake Pad Replacement & Hydraulic Check",
          cost: 34500.0,
          vendorName: "Apex Auto Engineering",
        },
      });

      // Create Crew payroll in LKR
      await prisma.crewAttendancePayroll.createMany({
        data: [
          {
            employeeName: "Kamal Perera",
            role: "DRIVER",
            busId: b1.id,
            date: today,
            dailyWage: 3500.0,
            advanceTaken: 1000.0,
            balanceOwed: 2500.0,
          },
          {
            employeeName: "Sunil Silva",
            role: "CONDUCTOR",
            busId: b1.id,
            date: today,
            dailyWage: 2800.0,
            advanceTaken: 500.0,
            balanceOwed: 2300.0,
          },
        ],
      });
    }

    return { success: true, data: "Database seeded successfully!" };
  } catch (error: any) {
    console.error("Seeding error:", error);
    return { success: false, error: error.message };
  }
}

