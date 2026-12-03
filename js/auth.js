// ==========================================
// XÁC THỰC, ĐỔI MẬT KHẨU & TỰ ĐĂNG XUẤT
// ==========================================

let isForcedPasswordChange = false;
let idleTimer = null;

// 1. Xử lý Đăng Nhập
async function handleLogin() {
  const code = document.getElementById("email").value.trim().replace(/\s+/g, "");
  const password = document.getElementById("password").value;
  const btn = document.getElementById("btn-login");

  if (!code || !password) return alert("Vui lòng điền đủ Mã giáo viên và mật khẩu!");

  btn.disabled = true;
  btn.innerText = "Đang kiểm tra...";

  const { data, error } = await client.auth.signInWithPassword({
    email: toAuthEmail(code),
    password: password
  });

  if (error) {
    alert("Đăng nhập thất bại: Sai mã giáo viên hoặc mật khẩu!");
    btn.disabled = false;
    btn.innerText = "Đăng Nhập Hệ Thống";
    return;
  }

  currentUser = data.user;
  await initApplication();
}

// 2. Đăng Xuất
async function handleLogout() {
  await client.auth.signOut();
  location.reload();
}

// Bật/tắt hiển thị mật khẩu
function togglePasswordVisibility(inputIds, checkboxId) {
  const isChecked = Boolean(document.getElementById(checkboxId)?.checked);
  inputIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.type = isChecked ? "text" : "password";
  });
}

// 3. Đổi mật khẩu & cập nhật Gmail khôi phục OTP (mọi tài khoản đều dùng được)
function openPasswordModal(isForced = false) {
  isForcedPasswordChange = Boolean(isForced);
  const p1El = document.getElementById("new_password");
  const p2El = document.getElementById("confirm_password");
  const otpEl = document.getElementById("profile_otp_email");
  const chkEl = document.getElementById("show_new_password");

  p1El.value = "";
  p2El.value = "";
  p1El.type = "password";
  p2El.type = "password";
  if (otpEl) otpEl.value = (userProfile && userProfile.otp_email) ? userProfile.otp_email : "";
  if (chkEl) chkEl.checked = false;

  const modal = document.getElementById("password-modal");
  const titleEl = modal.querySelector("h3");
  const cancelBtn = document.getElementById("btn-cancel-password");

  if (isForcedPasswordChange) {
    titleEl.innerText = "⚠️ Yêu cầu đổi mật khẩu lần đầu";
    if (cancelBtn) cancelBtn.classList.add("hidden");
  } else {
    titleEl.innerText = "Đổi mật khẩu & Gmail khôi phục";
    if (cancelBtn) cancelBtn.classList.remove("hidden");
  }
  modal.classList.remove("hidden");
}

function closePasswordModal() {
  if (isForcedPasswordChange) return;
  document.getElementById("password-modal").classList.add("hidden");
}

async function saveNewPassword() {
  const p1 = document.getElementById("new_password").value;
  const p2 = document.getElementById("confirm_password").value;
  const otpEmail = (document.getElementById("profile_otp_email")?.value || "").trim().toLowerCase();
  const btn = document.getElementById("btn-save-password");

  if (otpEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otpEmail) || otpEmail.endsWith("@noibo.edu.vn"))) {
    return alert("Vui lòng nhập đúng định dạng Gmail thật (VD: giaovien@gmail.com)!");
  }

  // Cho phép chỉ cập nhật Gmail khôi phục nếu không bị bắt buộc đổi mật khẩu và để trống ô mật khẩu
  const wantsPasswordChange = Boolean(p1 || p2 || isForcedPasswordChange);
  if (!wantsPasswordChange) {
    if (!otpEmail) return alert("Vui lòng nhập mật khẩu mới hoặc Gmail khôi phục muốn cập nhật!");
    btn.disabled = true;
    btn.innerText = "Đang lưu...";
    const { error: mailErr } = await client
      .from("profiles")
      .update({ otp_email: otpEmail })
      .eq("id", currentUser.id);
    btn.disabled = false;
    btn.innerText = "Cập nhật";
    if (mailErr) return alert("Lỗi lưu Gmail khôi phục: " + mailErr.message);
    if (userProfile) userProfile.otp_email = otpEmail;
    alert("Đã cập nhật Gmail nhận mã OTP khôi phục thành công!");
    document.getElementById("password-modal").classList.add("hidden");
    return;
  }

  if (!p1 || p1.length < 6) {
    return alert("Mật khẩu mới phải có ít nhất 6 ký tự!");
  }
  if (p1 === "123456" || p1 === "12345678") {
    return alert("Vì lý do bảo mật đề thi, vui lòng không đặt mật khẩu mặc định dễ đoán!");
  }
  if (p1 !== p2) {
    return alert("Mật khẩu xác nhận không khớp!");
  }

  btn.disabled = true;
  btn.innerText = "Đang lưu...";

  const { data: updatedAuth, error } = await client.auth.updateUser({
    password: p1,
    data: { must_change_pw: false, pw_changed_at: new Date().toISOString() }
  });

  if (!error) {
    if (updatedAuth && updatedAuth.user) {
      currentUser = updatedAuth.user;
    }
    if (userProfile) {
      const { error: rpcErr } = await client.rpc("complete_first_password_change");
      const profileUpdates = {};
      if (rpcErr) profileUpdates.must_change_pw = false;
      if (otpEmail) profileUpdates.otp_email = otpEmail;

      if (Object.keys(profileUpdates).length > 0) {
        await client
          .from("profiles")
          .update(profileUpdates)
          .eq("id", currentUser.id);
      }
      userProfile.must_change_pw = false;
      if (otpEmail) userProfile.otp_email = otpEmail;
    }
    isForcedPasswordChange = false;
  }

  btn.disabled = false;
  btn.innerText = "Cập nhật";

  if (error) {
    alert("Lỗi đổi mật khẩu: " + error.message);
  } else {
    alert("Đã cập nhật mật khẩu bảo mật thành công!");
    document.getElementById("password-modal").classList.add("hidden");
  }
}

// ==========================================
// 4. QUÊN MẬT KHẨU QUA EMAIL OTP (CHO TẤT CẢ TÀI KHOẢN)
// ==========================================
let forgotTargetTeacherCode = "";

function openForgotPasswordModal() {
  const loginCode = (document.getElementById("email")?.value || "").trim();
  const codeInput = document.getElementById("forgot_teacher_code");
  if (codeInput) codeInput.value = loginCode;

  forgotTargetTeacherCode = "";
  document.getElementById("forgot-step-1").classList.remove("hidden");
  document.getElementById("forgot-step-2").classList.add("hidden");

  ["forgot_otp_code", "forgot_new_password", "forgot_confirm_password"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  const p1 = document.getElementById("forgot_new_password");
  const p2 = document.getElementById("forgot_confirm_password");
  const chk = document.getElementById("show_forgot_pw");
  if (p1) p1.type = "password";
  if (p2) p2.type = "password";
  if (chk) chk.checked = false;

  document.getElementById("forgot-pw-modal").classList.remove("hidden");
}

function closeForgotPasswordModal() {
  document.getElementById("forgot-pw-modal").classList.add("hidden");
}

async function requestForgotPasswordOtp(isResend = false) {
  const codeInput = document.getElementById("forgot_teacher_code");
  const teacherCode = (isResend ? forgotTargetTeacherCode : (codeInput?.value || "")).trim().replace(/\s+/g, "");
  if (!teacherCode) {
    return alert("Vui lòng nhập Mã giáo viên hoặc Email tài khoản!");
  }

  const btn = document.getElementById(isResend ? "btn-resend-forgot-otp" : "btn-send-forgot-otp");
  const originalText = btn ? btn.innerText : "";
  if (btn) {
    btn.disabled = true;
    btn.innerText = "Đang gửi OTP...";
  }

  try {
    const formData = new URLSearchParams({
      action: "requestResetOtp",
      teacherCode: teacherCode
    });
    const res = await postToAppsScriptWithRetry(formData, null, 2);
    if (!res.success) {
      throw new Error(res.error || "Không thể gửi mã OTP");
    }

    forgotTargetTeacherCode = teacherCode;
    document.getElementById("forgot-step-1").classList.add("hidden");
    document.getElementById("forgot-step-2").classList.remove("hidden");
    document.getElementById("forgot-otp-banner").innerText =
      `Mã OTP gồm 6 chữ số đã được gửi tới ${res.maskedEmail} (hiệu lực 5 phút). Kiểm tra cả mục Thư rác (Spam) nếu chưa thấy.`;

    if (isResend) {
      alert(`Đã gửi lại mã OTP mới tới ${res.maskedEmail}!`);
    }
  } catch (err) {
    alert("Thông báo: " + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = originalText;
    }
  }
}

async function confirmForgotPasswordOtp() {
  const otpCode = (document.getElementById("forgot_otp_code")?.value || "").trim();
  const p1 = document.getElementById("forgot_new_password")?.value || "";
  const p2 = document.getElementById("forgot_confirm_password")?.value || "";
  const btn = document.getElementById("btn-confirm-forgot-otp");

  if (!/^\d{6}$/.test(otpCode)) {
    return alert("Vui lòng nhập đủ 6 chữ số OTP!");
  }
  if (!p1 || p1.length < 6) {
    return alert("Mật khẩu mới phải có ít nhất 6 ký tự!");
  }
  if (p1 === "123456" || p1 === "12345678") {
    return alert("Vui lòng không đặt mật khẩu mặc định 123456 hoặc 12345678!");
  }
  if (p1 !== p2) {
    return alert("Mật khẩu xác nhận không khớp!");
  }

  btn.disabled = true;
  btn.innerText = "Đang xác thực...";

  try {
    const formData = new URLSearchParams({
      action: "confirmResetOtp",
      teacherCode: forgotTargetTeacherCode,
      otpCode: otpCode,
      newPassword: p1
    });
    const res = await postToAppsScriptWithRetry(formData, null, 2);
    if (!res.success) {
      throw new Error(res.error || "Không thể đặt lại mật khẩu");
    }

    alert("Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay bằng mật khẩu mới.");
    const emailEl = document.getElementById("email");
    const pwEl = document.getElementById("password");
    if (emailEl) emailEl.value = forgotTargetTeacherCode;
    if (pwEl) pwEl.value = "";
    closeForgotPasswordModal();
  } catch (err) {
    alert("Lỗi: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = "Xác nhận & Đặt lại mật khẩu";
  }
}

// ==========================================
// BẢO MẬT PHÒNG MÁY: TỰ ĐĂNG XUẤT SAU 15 PHÚT KHÔNG THAO TÁC
// ==========================================
function resetIdleTimer() {
  clearTimeout(idleTimer);
  if (currentUser) {
    idleTimer = setTimeout(async () => {
      await client.auth.signOut();
      alert("Phiên làm việc đã tự động đăng xuất do không có thao tác trong 15 phút để bảo vệ dữ liệu!");
      location.reload();
    }, IDLE_TIMEOUT_MS);
  }
}

["mousemove", "mousedown", "keydown", "touchstart", "scroll"].forEach(evt => {
  document.addEventListener(evt, resetIdleTimer, true);
});
