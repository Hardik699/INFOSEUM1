import { Router, RequestHandler } from "express";
import { LeaveRecord } from "../models/LeaveRecord";
import { Employee } from "../models/Employee";

const router = Router();

// Get all leave records
const getLeaveRecords: RequestHandler = async (_req, res) => {
  try {
    const records = await LeaveRecord.find().sort({ createdAt: -1 });
    res.json({
      success: true,
      data: records,
      count: records.length,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to fetch leave records",
    });
  }
};

// Get leave records by employee ID
const getLeaveRecordsByEmployeeId: RequestHandler = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const year = req.query.year as string;

    let query: any = { employeeId };
    if (year) {
      query.year = parseInt(year, 10);
    }

    const records = await LeaveRecord.find(query).sort({ month: -1 });

    res.json({
      success: true,
      data: records,
      count: records.length,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to fetch leave records by employee",
    });
  }
};

// Get leave records by month and year
const getLeaveRecordsByMonth: RequestHandler = async (req, res) => {
  try {
    const { month, year } = req.params;

    const records = await LeaveRecord.find({
      month,
      year: parseInt(year, 10),
    });

    res.json({
      success: true,
      data: records,
      count: records.length,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to fetch leave records by month",
    });
  }
};

// Create leave record
const createLeaveRecord: RequestHandler = async (req, res) => {
  try {
    const recordData = req.body;

    const record = new LeaveRecord(recordData);
    await record.save();

    res.status(201).json({
      success: true,
      data: record,
      message: "Leave record created successfully",
    });
  } catch (error: any) {
    // Handle duplicate key error
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        error: `A leave record already exists for employee ${recordData.employeeId} in ${recordData.month}. Please update the existing record instead.`,
        isDuplicate: true,
      });
    }

    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to create leave record",
    });
  }
};

// Update leave record
const updateLeaveRecord: RequestHandler = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const record = await LeaveRecord.findByIdAndUpdate(id, updateData, {
      new: true,
      runValidators: true,
    });

    if (!record) {
      return res.status(404).json({
        success: false,
        error: "Leave record not found",
      });
    }

    res.json({
      success: true,
      data: record,
      message: "Leave record updated successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to update leave record",
    });
  }
};

// Delete leave record
const deleteLeaveRecord: RequestHandler = async (req, res) => {
  try {
    const { id } = req.params;

    const record = await LeaveRecord.findByIdAndDelete(id);

    if (!record) {
      return res.status(404).json({
        success: false,
        error: "Leave record not found",
      });
    }

    res.json({
      success: true,
      data: record,
      message: "Leave record deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to delete leave record",
    });
  }
};

// Bulk upload leave records
const bulkUploadLeaveRecords: RequestHandler = async (req, res) => {
  try {
    const { records, month, year } = req.body;
    const results = {
      success: 0,
      failed: 0,
      errors: [] as any[],
    };

    if (!records || !Array.isArray(records)) {
      return res.status(400).json({ success: false, error: "Invalid records format" });
    }

    for (const row of records) {
      try {
        // Find employee by ID or UAN Number
        const id = row.ID || row.id;
        const uan = row["UAN Number"] || row.uanNumber;

        let employee = null;
        if (id) {
          employee = await Employee.findOne({ employeeId: String(id) });
        }
        if (!employee && uan) {
          employee = await Employee.findOne({ uanNumber: String(uan) });
        }

        if (!employee) {
          results.failed++;
          results.errors.push({
            row: row.Name || row.id || "Unknown",
            error: `Employee not found (ID: ${id}, UAN: ${uan})`,
          });
          continue;
        }

        // Map fields based on Excel column names - NEW FORMAT ONLY
        // Excel columns: PL TOTAL LEAVE TAKEN, PL LEAVE BALANCE, LWP
        // System will AUTO-CALCULATE: Total Leave In Account = Leave Taken + Leave Balance
        
        let recordData: any = {
          employeeId: employee._id.toString(),
          month: month || new Date().toISOString().substring(0, 7),
          year: year || new Date().getFullYear(),

          // Paid Leave (PL)
          plLeaveAvailed: parseFloat(row["PL TOTAL LEAVE TAKEN"]) || 0,
          plSubsistingLeave: parseFloat(row["PL LEAVE BALANCE"]) || 0,
          plLwp: parseFloat(row["PL LWP"]) || 0,

          // Casual Leave (CL)
          clLeaveAvailed: parseFloat(row["CL TOTAL LEAVE TAKEN"]) || 0,
          clSubsistingLeave: parseFloat(row["CL LEAVE BALANCE"]) || 0,
          clLwp: parseFloat(row["CL LWP"]) || 0,

          // Sick Leave (SL)
          slLeaveAvailed: parseFloat(row["SL TOTAL LEAVE TAKEN"]) || 0,
          slSubsistingLeave: parseFloat(row["SL LEAVE BALANCE"]) || 0,
          slLwp: parseFloat(row["SL LWP"]) || 0,
          
          // Single LWP column (if separate PL/CL/SL LWP not provided)
          lwp: parseFloat(row["LWP"]) || 0,
        };

        // AUTO-CALCULATE "Total Leave In The Account"
        // Formula: Total = Leave Taken + Leave Balance
        recordData.plTotalLeaveInAccount = recordData.plLeaveAvailed + recordData.plSubsistingLeave;
        recordData.clTotalLeaveInAccount = recordData.clLeaveAvailed + recordData.clSubsistingLeave;
        recordData.slTotalLeaveInAccount = recordData.slLeaveAvailed + recordData.slSubsistingLeave;

        // If single LWP column exists, distribute it to PL LWP
        if (recordData.lwp > 0 && recordData.plLwp === 0 && recordData.clLwp === 0 && recordData.slLwp === 0) {
          recordData.plLwp = recordData.lwp;
        }

        // Log the calculated values
        console.log(`Processing employee ${employee.name || employee.employeeId}:`, {
          plTaken: recordData.plLeaveAvailed,
          plBalance: recordData.plSubsistingLeave,
          plTotal_Calculated: recordData.plTotalLeaveInAccount,
          plLwp: recordData.plLwp
        });

        // AUTOMATIC LWP DETECTION FROM NEGATIVE VALUES
        // If LEAVE TAKEN is negative (red/italic in Excel), move to LWP
        // This is the cleanest way to mark LWP values in Excel
        
        // For PL (Paid Leave)
        if (recordData.plLeaveAvailed < 0) {
          const lwpValue = Math.abs(recordData.plLeaveAvailed);
          console.log(`  → Detected negative PL LEAVE TAKEN (${recordData.plLeaveAvailed}), moving ${lwpValue} to LWP`);
          recordData.plLwp = recordData.plLwp + lwpValue;
          recordData.plLeaveAvailed = 0;
        }
        
        // For CL (Casual Leave)
        if (recordData.clLeaveAvailed < 0) {
          const lwpValue = Math.abs(recordData.clLeaveAvailed);
          console.log(`  → Detected negative CL LEAVE TAKEN (${recordData.clLeaveAvailed}), moving ${lwpValue} to LWP`);
          recordData.clLwp = recordData.clLwp + lwpValue;
          recordData.clLeaveAvailed = 0;
        }
        
        // For SL (Sick Leave)
        if (recordData.slLeaveAvailed < 0) {
          const lwpValue = Math.abs(recordData.slLeaveAvailed);
          console.log(`  → Detected negative SL LEAVE TAKEN (${recordData.slLeaveAvailed}), moving ${lwpValue} to LWP`);
          recordData.slLwp = recordData.slLwp + lwpValue;
          recordData.slLeaveAvailed = 0;
        }
        
        // Also handle negative subsisting leave
        if (recordData.plSubsistingLeave < 0) {
          const lwpValue = Math.abs(recordData.plSubsistingLeave);
          console.log(`  → Detected negative PL SUBSISTING (${recordData.plSubsistingLeave}), moving ${lwpValue} to LWP`);
          recordData.plLwp = recordData.plLwp + lwpValue;
          recordData.plSubsistingLeave = 0;
        }
        
        if (recordData.clSubsistingLeave < 0) {
          const lwpValue = Math.abs(recordData.clSubsistingLeave);
          console.log(`  → Detected negative CL SUBSISTING (${recordData.clSubsistingLeave}), moving ${lwpValue} to LWP`);
          recordData.clLwp = recordData.clLwp + lwpValue;
          recordData.clSubsistingLeave = 0;
        }
        
        if (recordData.slSubsistingLeave < 0) {
          const lwpValue = Math.abs(recordData.slSubsistingLeave);
          console.log(`  → Detected negative SL SUBSISTING (${recordData.slSubsistingLeave}), moving ${lwpValue} to LWP`);
          recordData.slLwp = recordData.slLwp + lwpValue;
          recordData.slSubsistingLeave = 0;
        }
        
        console.log(`  ✓ Final values - PL LWP: ${recordData.plLwp}, CL LWP: ${recordData.clLwp}, SL LWP: ${recordData.slLwp}`);

        // Log final values after transformation
        console.log(`  Final values:`, {
          plLeaveAvailed: recordData.plLeaveAvailed,
          clLeaveAvailed: recordData.clLeaveAvailed,
          slLeaveAvailed: recordData.slLeaveAvailed,
          plLwp: recordData.plLwp,
          clLwp: recordData.clLwp,
          slLwp: recordData.slLwp
        });

        // Save or update
        await LeaveRecord.findOneAndUpdate(
          { employeeId: recordData.employeeId, month: recordData.month },
          recordData,
          { upsert: true, new: true }
        );

        results.success++;
      } catch (err) {
        results.failed++;
        results.errors.push({
          row: row.Name || row.id || "Unknown",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    res.json({ success: true, results });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Bulk upload failed",
    });
  }
};

router.post("/", createLeaveRecord);
router.post("/bulk-upload", bulkUploadLeaveRecords);
router.get("/", getLeaveRecords);
router.get("/employee/:employeeId", getLeaveRecordsByEmployeeId);
router.get("/month/:month/:year", getLeaveRecordsByMonth);
router.delete("/:id", deleteLeaveRecord);
router.put("/:id", updateLeaveRecord);

export { router as leaveRecordsRouter };
