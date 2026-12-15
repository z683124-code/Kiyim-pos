import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth, hashPassword, toSafeUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const existingUser = await DBStore.getUserById(id);
    if (!existingUser) {
      return NextResponse.json({ success: false, error: "Foydalanuvchi topilmadi" }, { status: 404 });
    }

    const body = await req.json();
    const { name, role, registerId, isBlocked, isPendingApproval, temporaryPassword, canCrossRegisterReturn } = body;

    const updates: any = {};
    const oldValues: any = {};
    const newValues: any = {};

    if (canCrossRegisterReturn !== undefined) {
      oldValues.canCrossRegisterReturn = existingUser.canCrossRegisterReturn;
      newValues.canCrossRegisterReturn = Boolean(canCrossRegisterReturn);
      updates.canCrossRegisterReturn = Boolean(canCrossRegisterReturn);
    }

    if (isPendingApproval !== undefined) {
      oldValues.isPendingApproval = existingUser.isPendingApproval;
      newValues.isPendingApproval = Boolean(isPendingApproval);
      updates.isPendingApproval = Boolean(isPendingApproval);
    }

    if (name !== undefined && name.trim()) {
      oldValues.name = existingUser.name;
      newValues.name = name.trim();
      updates.name = name.trim();
    }

    if (role !== undefined) {
      if (existingUser._id === admin._id && role !== "ADMIN") {
        return NextResponse.json({ success: false, error: "Admin o‘z rolini o‘zgartira olmaydi" }, { status: 400 });
      }
      oldValues.role = existingUser.role;
      newValues.role = role;
      updates.role = role;
    }

    if (registerId !== undefined) {
      oldValues.registerId = existingUser.registerId;
      newValues.registerId = registerId;
      updates.registerId = registerId;
      if (registerId) {
        const reg = await DBStore.getRegisterById(registerId);
        updates.registerName = reg ? reg.name : undefined;
      } else {
        updates.registerName = undefined;
      }
    }

    if (isBlocked !== undefined) {
      if (existingUser._id === admin._id) {
        return NextResponse.json({ success: false, error: "Admin o‘zini bloklay olmaydi" }, { status: 400 });
      }
      oldValues.isBlocked = existingUser.isBlocked;
      newValues.isBlocked = isBlocked;
      updates.isBlocked = Boolean(isBlocked);
    }

    if (temporaryPassword && temporaryPassword.length >= 4) {
      updates.passwordHash = await hashPassword(temporaryPassword);
      updates.mustChangePassword = true;
      newValues.passwordReset = true;
    }

    const updatedUser = await DBStore.updateUser(id, updates);

    await DBStore.logAudit({
      userId: admin._id,
      userName: admin.name,
      userRole: "ADMIN",
      action: `Xodim tahrirlandi: ${existingUser.name}`,
      entity: "user",
      entityId: id,
      oldValue: oldValues,
      newValue: newValues,
    });

    return NextResponse.json({
      success: true,
      message: "Xodim ma’lumotlari muvaffaqiyatli yangilandi",
      user: updatedUser ? toSafeUser(updatedUser) : null,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    if (id === admin._id) {
      return NextResponse.json({ success: false, error: "Admin o‘z akkauntini o‘chira olmaydi" }, { status: 400 });
    }

    const targetUser = await DBStore.getUserById(id);
    if (!targetUser) {
      return NextResponse.json({ success: false, error: "Foydalanuvchi topilmadi" }, { status: 404 });
    }

    await DBStore.deleteUser(id);

    await DBStore.logAudit({
      userId: admin._id,
      userName: admin.name,
      userRole: "ADMIN",
      action: `Xodim o‘chirildi: ${targetUser.name} (${targetUser.login})`,
      entity: "user",
      entityId: id,
      oldValue: { name: targetUser.name, login: targetUser.login, role: targetUser.role },
    });

    return NextResponse.json({
      success: true,
      message: "Xodim o‘chirildi",
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
