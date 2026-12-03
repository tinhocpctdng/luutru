// ==========================================
// QUẢN LÝ NGƯỜI DÙNG (CHỈ QUẢN TRỊ VIÊN GỐC)
// ==========================================

async function loadAllUsers() {
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  const tbody = document.getElementById("users-body");

  if (error) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-red-500">Lỗi tải danh sách: ${escapeHTML(error.message)}</td></tr>`;
    return;
  }

  allUsersCache = data || [];
  const validIds = new Set(allUsersCache.map(u => u.id));
  selectedUserIds.forEach(id => {
    if (!validIds.has(id)) selectedUserIds.delete(id);
  });

  filterUserTable();
}

function filterUserTable() {
  const selectedDept = document.getElementById("filter_user_department")?.value || "all";
  const keyword = (document.getElementById("search_user_input")?.value || "").trim().toLowerCase();

  const filtered = allUsersCache.filter(u => {
    if (selectedDept !== "all") {
      const userDept = u.role === "admin" ? "Ban Giám Hiệu" : (u.department || "Chưa phân tổ");
      if (userDept !== selectedDept) return false;
    }
    if (keyword) {
      const displayCode = cleanTeacherCode(u.email).toLowerCase();
      const matchName = u.full_name && u.full_name.toLowerCase().includes(keyword);
      const matchCode = displayCode.includes(keyword);
      if (!matchName && !matchCode) return false;
    }
    return true;
  });

  currentFilteredUsers = filtered;
  renderUsersTable(filtered);
}

function renderUsersTable(usersList) {
  const tbody = document.getElementById("users-body");
  const countLabel = document.getElementById("user-count-label");
  if (countLabel) countLabel.innerText = `Hiển thị: ${usersList.length} / ${allUsersCache.length} tài khoản`;

  tbody.innerHTML = "";
  if (usersList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-6 text-center text-slate-400 italic">Không tìm thấy tài khoản nào phù hợp với điều kiện lọc.</td></tr>`;
    updateBulkActionUI();
    return;
  }

  const posBadge = {
    gvcn: '<span class="ml-1.5 px-2 py-0.5 text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">GVCN</span>',
    doan: '<span class="ml-1.5 px-2 py-0.5 text-[11px] bg-sky-50 text-sky-700 border border-sky-200 rounded-full">Cán bộ Đoàn</span>'
  };

  usersList.forEach(user => {
    const isChecked = selectedUserIds.has(user.id);
    const displayCode = cleanTeacherCode(user.email);
    const safeUid = escapeHTML(user.id);
    const roleLabel =
      user.role === "admin" ? '<span class="text-purple-600 font-bold">Ban Giám Hiệu</span>' :
      user.role === "hod" ? '<span class="text-blue-600 font-bold">Tổ trưởng</span>' :
      user.role === "vice_hod" ? '<span class="text-indigo-600 font-bold">Tổ phó</span>' :
      user.role === "clerk" ? '<span class="text-amber-600 font-bold">Văn thư</span>' : "Giáo viên";

    const extraPos = posBadge[user.position] || "";

    const tr = document.createElement("tr");
    tr.className = isChecked ? "bg-purple-50/70 transition" : "hover:bg-slate-50 transition";
    tr.innerHTML = `
      <td class="p-3.5 text-center">
        <input type="checkbox" ${isChecked ? "checked" : ""} onchange="toggleSingleUser('${safeUid}', this.checked)"
               class="rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer">
      </td>
      <td class="p-3.5 font-semibold text-slate-900">${escapeHTML(user.full_name)}</td>
      <td class="p-3.5 font-bold text-blue-700">${escapeHTML(displayCode || "N/A")}</td>
      <td class="p-3.5 text-slate-600">${user.role === "admin" ? '<span class="text-slate-400 italic">- Ban Giám Hiệu -</span>' : escapeHTML(user.department)}</td>
      <td class="p-3.5">${roleLabel}${extraPos}</td>
      <td class="p-3.5 text-right space-x-1.5 whitespace-nowrap">
        <button data-id="${safeUid}" data-name="${escapeHTML(user.full_name)}" data-dept="${escapeHTML(user.department)}" data-role="${escapeHTML(user.role)}" data-pos="${escapeHTML(user.position || "none")}" data-otp-email="${escapeHTML(user.otp_email || "")}"
                onclick="openEditModalFromBtn(this)"
                class="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg text-xs font-semibold transition">Sửa</button>
        ${user.id !== currentUser.id ? `<button data-id="${safeUid}" data-name="${escapeHTML(user.full_name)}" data-code="${escapeHTML(displayCode || "N/A")}" onclick="openResetPasswordModalFromBtn(this)" class="bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2.5 py-1 rounded-lg text-xs font-semibold transition">Cấp lại MK</button>` : ""}
        <button onclick="deleteUserProfile('${safeUid}')"
                class="bg-red-50 hover:bg-red-100 text-red-600 px-2.5 py-1 rounded-lg text-xs font-semibold transition">Xóa</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  updateBulkActionUI();
}

function toggleSingleUser(userId, isChecked) {
  if (isChecked) selectedUserIds.add(userId);
  else selectedUserIds.delete(userId);
  renderUsersTable(currentFilteredUsers);
}

function toggleSelectAllUsers(checkbox) {
  if (checkbox.checked) {
    currentFilteredUsers.forEach(u => selectedUserIds.add(u.id));
  } else {
    currentFilteredUsers.forEach(u => selectedUserIds.delete(u.id));
  }
  renderUsersTable(currentFilteredUsers);
}

function clearSelectedUsers() {
  selectedUserIds.clear();
  renderUsersTable(currentFilteredUsers);
}

function updateBulkActionUI() {
  const bulkBar = document.getElementById("bulk-user-actions");
  const countEl = document.getElementById("selected-users-count");
  const selectAllEl = document.getElementById("select_all_users");

  if (countEl) countEl.innerText = selectedUserIds.size;
  if (bulkBar) {
    bulkBar.classList.toggle("hidden", selectedUserIds.size === 0);
  }

  if (selectAllEl) {
    if (currentFilteredUsers.length === 0) {
      selectAllEl.checked = false;
      selectAllEl.indeterminate = false;
    } else {
      const selectedInView = currentFilteredUsers.filter(u => selectedUserIds.has(u.id)).length;
      selectAllEl.checked = selectedInView === currentFilteredUsers.length;
      selectAllEl.indeterminate = selectedInView > 0 && selectedInView < currentFilteredUsers.length;
    }
  }
}

function formatUsersForExcel(users) {
  return users.map(user => ({
    "Mã GV": sanitizeExcelCell(cleanTeacherCode(user.email)),
    "Mật khẩu": "",
    "Họ và tên": sanitizeExcelCell(user.full_name),
    "Tổ bộ môn": sanitizeExcelCell(user.role === "admin" ? "Không áp dụng" : user.department),
    "Quyền hạn": sanitizeExcelCell(getRoleLabel(user.role)),
    "Chức vụ kiêm nhiệm": sanitizeExcelCell(getPositionLabel(user.position)),
    "Gmail OTP": sanitizeExcelCell(user.otp_email || "")
  }));
}

function downloadUsersWorkbook(users, sheetName, fileName) {
  const worksheet = XLSX.utils.json_to_sheet(formatUsersForExcel(users));
  worksheet["!cols"] = [{ wch: 15 }, { wch: 14 }, { wch: 25 }, { wch: 28 }, { wch: 18 }, { wch: 22 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, fileName);
}

function exportSelectedUsersToExcel() {
  if (selectedUserIds.size === 0) return alert("Vui lòng chọn ít nhất 1 tài khoản!");
  const selectedList = allUsersCache.filter(u => selectedUserIds.has(u.id));
  downloadUsersWorkbook(selectedList, "TaiKhoanDaChon", `DanhSach_DaChon_${selectedList.length}GV.xlsx`);
}

async function exportUsersToExcel() {
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) return alert("Lỗi tải dữ liệu: " + error.message);
  downloadUsersWorkbook(data || [], "DanhSachGiaoVien", "DanhSachGiaoVien.xlsx");
}

async function bulkChangeDepartment() {
  const targetDept = document.getElementById("bulk_target_dept").value;
  if (!targetDept) return alert("Vui lòng chọn tổ bộ môn muốn chuyển đến!");
  if (selectedUserIds.size === 0) return;

  const ids = Array.from(selectedUserIds).filter(id => id !== currentUser.id);
  if (ids.length === 0) return alert("Không thể thay đổi tổ của tài khoản Admin đang đăng nhập!");

  if (!confirm(`Chuyển ${ids.length} tài khoản đã chọn sang tổ "${targetDept}"?`)) return;

  const { error } = await client.from("profiles")
    .update({ department: targetDept })
    .in("id", ids);

  if (error) {
    alert("Lỗi cập nhật tổ: " + error.message);
  } else {
    alert(`Đã chuyển ${ids.length} tài khoản sang tổ ${targetDept} thành công!`);
    document.getElementById("bulk_target_dept").value = "";
    loadAllUsers();
  }
}

async function bulkDeleteSelectedUsers() {
  if (selectedUserIds.size === 0) return;

  const idsToDelete = Array.from(selectedUserIds).filter(id => id !== currentUser.id);
  if (idsToDelete.length === 0) {
    return alert("Bạn không thể tự xóa tài khoản của chính mình đang đăng nhập!");
  }

  if (!confirm(`CẢNH BÁO: Bạn có chắc chắn muốn vô hiệu hóa ${idsToDelete.length} tài khoản đã chọn? (Hồ sơ cũ của giáo viên vẫn được giữ an toàn)`)) return;

  // Dùng Soft Delete để không làm mất hồ sơ lịch sử (tương thích ON DELETE RESTRICT)
  const { error } = await client.from("profiles")
    .update({ deleted_at: new Date().toISOString(), deleted_by: currentUser.id })
    .in("id", idsToDelete);

  if (error) {
    alert("Lỗi khi xóa hàng loạt: " + error.message);
  } else {
    alert(`Đã xóa thành công ${idsToDelete.length} tài khoản!`);
    selectedUserIds.clear();
    loadAllUsers();
  }
}

function openEditModalFromBtn(btn) {
  openEditModal(
    btn.getAttribute("data-id"),
    btn.getAttribute("data-name"),
    btn.getAttribute("data-dept"),
    btn.getAttribute("data-role"),
    btn.getAttribute("data-pos"),
    btn.getAttribute("data-otp-email") || ""
  );
}

function openEditModal(id, name, dept, role, pos, otpEmail = "") {
  document.getElementById("edit_user_id").value = id;
  document.getElementById("edit_full_name").value = name;
  document.getElementById("edit_department").value = dept;
  document.getElementById("edit_role").value = role;
  document.getElementById("edit_position").value = pos || "none";
  const otpEl = document.getElementById("edit_otp_email");
  if (otpEl) otpEl.value = otpEmail || "";
  document.getElementById("edit-user-modal").classList.remove("hidden");
  document.getElementById("edit_department").disabled = role === "admin";
}

function closeEditModal() {
  document.getElementById("edit-user-modal").classList.add("hidden");
}

function openResetPasswordModalFromBtn(btn) {
  const id = btn.getAttribute("data-id");
  const name = btn.getAttribute("data-name") || "";
  const code = btn.getAttribute("data-code") || "";

  document.getElementById("reset_pw_user_id").value = id;
  document.getElementById("reset_pw_user_label").innerText = `Tài khoản: ${name} (Mã GV: ${code})`;

  const pwEl = document.getElementById("reset_pw_input");
  const showChk = document.getElementById("show_reset_pw");
  const forceChk = document.getElementById("reset_pw_force_change");
  if (pwEl) {
    pwEl.value = "";
    pwEl.type = "password";
  }
  if (showChk) showChk.checked = false;
  if (forceChk) forceChk.checked = true;

  document.getElementById("reset-pw-modal").classList.remove("hidden");
}

function closeResetPasswordModal() {
  document.getElementById("reset-pw-modal").classList.add("hidden");
}

function generateTempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz";
  const nums = "23456789";
  const syms = "@#$!";
  const pick = (pool) => pool[Math.floor(Math.random() * pool.length)];
  const temp = "Pct" + pick(syms) + pick(nums) + pick(nums) + pick(chars) + pick(nums);

  const pwEl = document.getElementById("reset_pw_input");
  const showChk = document.getElementById("show_reset_pw");
  if (pwEl) {
    pwEl.value = temp;
    pwEl.type = "text";
  }
  if (showChk) showChk.checked = true;
}

async function submitAdminResetPassword() {
  const targetUserId = document.getElementById("reset_pw_user_id").value;
  const newPassword = document.getElementById("reset_pw_input").value;
  const forceChange = Boolean(document.getElementById("reset_pw_force_change")?.checked);
  const labelText = document.getElementById("reset_pw_user_label").innerText;
  const btn = document.getElementById("btn-confirm-reset-pw");

  if (!newPassword || newPassword.length < 6) {
    return alert("Mật khẩu cấp lại phải có ít nhất 6 ký tự!");
  }
  if (newPassword === "123456" || newPassword === "12345678") {
    return alert("Vì lý do bảo mật, không đặt mật khẩu tạm là 123456 hoặc 12345678!");
  }

  btn.disabled = true;
  btn.innerText = "Đang cấp lại...";

  try {
    const { data: { session } } = await client.auth.getSession();
    const formData = new URLSearchParams({
      action: "adminResetPassword",
      targetUserId: targetUserId,
      newPassword: newPassword,
      forceChange: forceChange ? "true" : "false",
      accessToken: session ? session.access_token : ""
    });

    const res = await postToAppsScriptWithRetry(formData, btn, 2);
    if (!res.success) {
      throw new Error(res.error || "Không thể cấp lại mật khẩu");
    }

    alert(
      `Đã cấp lại mật khẩu thành công!\n` +
      `${labelText}\n` +
      `Mật khẩu mới: ${newPassword}\n\n` +
      (forceChange ? "Giáo viên sẽ được yêu cầu đổi mật khẩu ngay khi đăng nhập lại." : "")
    );
    closeResetPasswordModal();
    loadAllUsers();
  } catch (err) {
    alert("Lỗi cấp lại mật khẩu: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "Cấp lại mật khẩu";
  }
}

async function saveUserUpdate() {
  const id = document.getElementById("edit_user_id").value;
  const full_name = document.getElementById("edit_full_name").value.trim();
  let department = document.getElementById("edit_department").value;
  const role = document.getElementById("edit_role").value;
  const position = document.getElementById("edit_position").value;
  const otp_email = (document.getElementById("edit_otp_email")?.value || "").trim().toLowerCase() || null;

  if (role === "admin") department = "Không áp dụng";
  if (!full_name) return alert("Vui lòng nhập tên");
  if (otp_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otp_email)) {
    return alert("Định dạng Gmail OTP không hợp lệ!");
  }

  const { error } = await client.from("profiles")
    .update({ full_name, department, role, position, otp_email })
    .eq("id", id);

  if (error) {
    alert("Lỗi cập nhật: " + error.message);
  } else {
    alert("Cập nhật thông tin thành công!");
    closeEditModal();
    loadAllUsers();
  }
}

function openAddModal() {
  document.getElementById("add_email").value = "";
  document.getElementById("add_password").value = "";
  document.getElementById("add_full_name").value = "";
  document.getElementById("add_position").value = "none";
  const otpEl = document.getElementById("add_otp_email");
  if (otpEl) otpEl.value = "";
  document.getElementById("add-user-modal").classList.remove("hidden");
  document.getElementById("add_department").disabled = document.getElementById("add_role").value === "admin";
}

function closeAddModal() {
  document.getElementById("add-user-modal").classList.add("hidden");
}

async function saveNewUser() {
  const teacherCode = document.getElementById("add_email").value.trim().replace(/\s+/g, "");
  const password = document.getElementById("add_password").value;
  const full_name = document.getElementById("add_full_name").value.trim();
  let department = document.getElementById("add_department").value;
  const role = document.getElementById("add_role").value;
  const position = document.getElementById("add_position").value;
  const otp_email = (document.getElementById("add_otp_email")?.value || "").trim().toLowerCase() || null;

  if (role === "admin") department = "Không áp dụng";
  const btn = document.getElementById("btn-save-new-user");

  if (!teacherCode || !password || !full_name) {
    return alert("Vui lòng nhập đầy đủ Mã giáo viên, Mật khẩu và Họ tên!");
  }
  if (otp_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otp_email)) {
    return alert("Định dạng Gmail OTP không hợp lệ!");
  }
  if (password.length < 6) {
    return alert("Mật khẩu phải có ít nhất 6 ký tự!");
  }

  btn.disabled = true;
  btn.innerText = "Đang tạo...";

  const authEmail = toAuthEmail(teacherCode);
  const adminAuthClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  const { data, error } = await adminAuthClient.auth.signUp({
    email: authEmail,
    password: password,
    options: {
      data: { full_name, department, role, position, must_change_pw: true }
    }
  });

  if (!error && data && data.user) {
    await new Promise(resolve => setTimeout(resolve, 200));
    await client.from("profiles").upsert({
      id: data.user.id,
      email: teacherCode,
      full_name: full_name,
      department: department,
      role: role,
      position: position,
      otp_email: otp_email,
      must_change_pw: true
    });
  }

  btn.disabled = false;
  btn.innerText = "Tạo tài khoản";

  if (error) {
    alert("Lỗi tạo tài khoản: " + error.message);
  } else {
    alert(`Đã tạo tài khoản "${teacherCode}" thành công!`);
    closeAddModal();
    setTimeout(() => loadAllUsers(), 800);
  }
}

async function deleteUserProfile(id) {
  if (id === currentUser.id) {
    return alert("Bạn không thể tự xóa tài khoản của chính mình đang đăng nhập!");
  }

  const confirmDelete = confirm("CẢNH BÁO: Hành động này sẽ vô hiệu hóa tài khoản giáo viên khỏi hệ thống (hồ sơ cũ vẫn được bảo toàn). Bạn có chắc chắn?");
  if (!confirmDelete) return;

  const { error } = await client.from("profiles")
    .update({ deleted_at: new Date().toISOString(), deleted_by: currentUser.id })
    .eq("id", id);

  if (error) {
    alert("Lỗi xóa tài khoản: " + error.message);
  } else {
    alert("Đã xóa hồ sơ giáo viên thành công!");
    loadAllUsers();
  }
}

async function importUsersFromExcel(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (evt) => {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName]);

      if (jsonData.length === 0) return alert("File Excel trống!");

      let createdCount = 0;
      let updatedCount = 0;
      let failCount = 0;
      const errorLogs = [];

      const adminAuthClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });

      const tbody = document.getElementById("users-body");

      for (let i = 0; i < jsonData.length; i++) {
        const row = jsonData[i];
        const rawCode = row["Mã GV"] !== undefined ? row["Mã GV"] : row["Email"];
        const teacherCode = rawCode ? String(rawCode).trim().replace(/\s+/g, "") : "";

        const password = row["Mật khẩu"] ? String(row["Mật khẩu"]).trim() : "123456";
        const fullName = row["Họ và tên"] ? String(row["Họ và tên"]).trim() : "";
        let dept = normalizeDepartmentName(row["Tổ bộ môn"]);
        const roleStr = row["Quyền hạn"] ? String(row["Quyền hạn"]).trim() : "Giáo viên";
        const posStr = row["Chức vụ kiêm nhiệm"] ? String(row["Chức vụ kiêm nhiệm"]).trim().toLowerCase() : "";
        const rawOtpEmail = row["Gmail OTP"] || row["Email OTP"] || row["Gmail"] || "";
        const otpEmail = rawOtpEmail ? String(rawOtpEmail).trim().toLowerCase() : null;

        if (!teacherCode || !fullName) continue;

        tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-blue-600 font-semibold">Đang đồng bộ dòng ${i + 1}/${jsonData.length}: ${escapeHTML(fullName)} (${escapeHTML(teacherCode)})...</td></tr>`;

        let role = "teacher";
        if (roleStr === "Quản trị viên" || roleStr === "Admin" || roleStr === "Ban Giám Hiệu") role = "admin";
        else if (roleStr === "Tổ trưởng") role = "hod";
        else if (roleStr === "Tổ phó") role = "vice_hod";
        else if (roleStr === "Nhân viên Văn thư" || roleStr === "Văn thư") role = "clerk";

        if (role === "admin") dept = "Không áp dụng";

        let position = "none";
        if (posStr.includes("chủ nhiệm") || posStr === "gvcn") position = "gvcn";
        else if (posStr.includes("đoàn") || posStr.includes("bí thư") || posStr.includes("công đoàn") || posStr === "doan") position = "doan";

        const authEmail = toAuthEmail(teacherCode);

        const { data: existingUser } = await client
          .from("profiles")
          .select("id")
          .in("email", [teacherCode, authEmail])
          .maybeSingle();

        if (existingUser) {
          const updateFields = {
            email: teacherCode,
            full_name: fullName,
            department: dept,
            role: role,
            position: position
          };
          if (otpEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otpEmail)) {
            updateFields.otp_email = otpEmail;
          }
          const { error: updateErr } = await client
            .from("profiles")
            .update(updateFields)
            .eq("id", existingUser.id);

          if (!updateErr) updatedCount++;
          else {
            failCount++;
            errorLogs.push(`${teacherCode}: ${updateErr.message}`);
          }
        } else {
          if (password.length < 6) {
            failCount++;
            errorLogs.push(`${teacherCode}: Mật khẩu phải từ 6 ký tự trở lên`);
            continue;
          }

          const { data: signUpData, error: signUpErr } = await adminAuthClient.auth.signUp({
            email: authEmail,
            password: password,
            options: {
              data: { full_name: fullName, department: dept, role: role, position: position, must_change_pw: true }
            }
          });

          if (!signUpErr) {
            if (signUpData && signUpData.user) {
              await new Promise(resolve => setTimeout(resolve, 200));
              await client.from("profiles").upsert({
                id: signUpData.user.id,
                email: teacherCode,
                full_name: fullName,
                department: dept,
                role: role,
                position: position,
                otp_email: (otpEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otpEmail)) ? otpEmail : null,
                must_change_pw: true
              });
            }
            createdCount++;
          } else {
            failCount++;
            errorLogs.push(`${teacherCode}: ${signUpErr.message}`);
          }

          await new Promise(resolve => setTimeout(resolve, 250));
        }
      }

      let summary = `Hoàn tất đồng bộ dữ liệu!\n- Tạo mới: ${createdCount} tài khoản\n- Cập nhật: ${updatedCount} tài khoản\n- Lỗi/Bỏ qua: ${failCount} dòng`;
      if (errorLogs.length > 0) summary += `\n\nChi tiết lỗi:\n` + errorLogs.slice(0, 5).join("\n");
      alert(summary);

      setTimeout(() => loadAllUsers(), 1000);
    } catch (error) {
      alert("Lỗi đọc file Excel: " + error.message);
      loadAllUsers();
    }
  };

  reader.readAsArrayBuffer(file);
  e.target.value = "";
}
