// ==========================================
// NỘP HỒ SƠ, HỒ SƠ CÁ NHÂN & KHO CHUNG TOÀN TRƯỜNG
// ==========================================

// Thu hồi tệp rác trên Google Drive nếu bước ghi DB Supabase thất bại
async function rollbackDriveUpload(fileId, accessToken) {
  if (!fileId) return;
  try {
    const formData = new URLSearchParams({
      action: "rollbackUpload",
      fileId: String(fileId),
      accessToken: accessToken || ""
    });
    await postToAppsScriptWithRetry(formData, null, 1);
  } catch (rollbackErr) {
    console.warn("Không thể tự động thu hồi tệp trên Drive:", rollbackErr);
  }
}

// 1. Tải file lên Google Drive qua Google Apps Script
async function handleUpload(e) {
  e.preventDefault();
  const fileInput = document.getElementById("file_input");
  const file = fileInput.files[0];

  const validationError = validateUploadFile(file);
  if (validationError) return alert(validationError);

  const category = document.getElementById("category").value;
  const grade = document.getElementById("grade").value;
  const week_no = document.getElementById("week_no").value;
  const title = document.getElementById("doc_title").value.trim();
  const btn = document.getElementById("btn-submit");

  if (!title) return alert("Vui lòng nhập tên bài học / tiêu đề hồ sơ!");

  const isSharedDoc = SHARED_CATEGORIES.includes(category);
  const isConfidentialDoc = CONFIDENTIAL_CATEGORIES.includes(category);

  btn.disabled = true;
  btn.innerText = isConfidentialDoc ? "Đang mã hóa & lưu vào kho bảo mật..." : "Đang đẩy tệp lên hệ thống...";

  try {
    const { data: { session } } = await client.auth.getSession();
    let finalFileUrl = "";
    let storageLabel = "";
    let uploadedDriveFileId = "";
    let uploadedPrivatePath = "";

    if (isConfidentialDoc) {
      // 4 mục mật: lưu trực tiếp vào Supabase Storage Private Bucket với tên UUID
      const ext = String(file.name || "").split(".").pop().toLowerCase();
      uploadedPrivatePath = `${category}/${currentUser.id}/${generateFileUuid()}.${ext}`;

      const { error: storageErr } = await client.storage
        .from(CONFIDENTIAL_BUCKET)
        .upload(uploadedPrivatePath, file, {
          contentType: getMimeTypeByExt(ext),
          upsert: false
        });

      if (storageErr) {
        throw new Error("Lỗi lưu kho bảo mật Supabase (hãy đảm bảo đã chạy SQL Bước 4): " + storageErr.message);
      }

      finalFileUrl = `sb-private://${uploadedPrivatePath}`;
      storageLabel = `private/${uploadedPrivatePath}`;
    } else {
      // Các mục thông thường: lưu lên Google Drive qua Apps Script
      const base64Data = await readFileAsBase64(file);
      const formData = new URLSearchParams();
      formData.append("fileName", file.name);
      formData.append("mimeType", file.type || "application/octet-stream");
      formData.append("fileData", base64Data);
      formData.append("teacherName", userProfile.full_name);
      formData.append("week", week_no);
      formData.append("department", userProfile.department);
      formData.append("category", category);
      if (isSharedDoc) formData.append("isTemplate", "true");
      formData.append("accessToken", session ? session.access_token : "");

      const result = await postToAppsScriptWithRetry(formData, btn);
      if (!result.success) throw new Error(result.error || "Lỗi Google Drive");

      uploadedDriveFileId = result.fileId || "";
      finalFileUrl = result.fileUrl;
      const deptSlug = toSlug(userProfile.department);
      storageLabel = isSharedDoc
        ? `00_cong-khai/${category}/${file.name}`
        : `GoogleDrive/02_to-chuyen-mon/${deptSlug}/${category}`;
    }

    const { error: dbError } = await client.from("submissions").insert({
      teacher_id: currentUser.id,
      teacher_name: userProfile.full_name,
      department: userProfile.department,
      category: category,
      grade: grade && grade !== "all" ? parseInt(grade, 10) : null,
      week_no: week_no ? parseInt(week_no, 10) : null,
      title: title,
      file_name: file.name,
      file_url: finalFileUrl,
      storage_path: storageLabel,
      status: isSharedDoc ? "approved" : "pending"
    });

    if (dbError) {
      if (uploadedPrivatePath) {
        await client.storage.from(CONFIDENTIAL_BUCKET).remove([uploadedPrivatePath]).catch(() => {});
      } else if (uploadedDriveFileId) {
        await rollbackDriveUpload(uploadedDriveFileId, session ? session.access_token : "");
      }
      throw new Error("Lỗi lưu DB Supabase (đã thu hồi tệp): " + dbError.message);
    }

    alert(
      isConfidentialDoc
        ? "Đã nộp tài liệu mật vào Kho Bảo Mật (chỉ mở bằng liên kết tạm 60 giây)!"
        : "Đã nộp hồ sơ thành công vào Kho lưu trữ của nhà trường!"
    );
    fileInput.value = "";
    document.getElementById("doc_title").value = "";
    loadMySubmissions();
    if (isSharedDoc) loadSharedDocs();
    if (typeof loadFooterStats === "function") loadFooterStats();
    switchTab("my-docs");
  } catch (err) {
    alert("Thao tác thất bại: " + err.message);
    console.error(err);
  } finally {
    btn.disabled = false;
    btn.innerText = "Nộp hồ sơ lên hệ thống";
  }
}

// 2. Lấy danh sách hồ sơ cá nhân
async function loadMySubmissions() {
  const { data } = await client.from("submissions")
    .select("id, week_no, grade, category, title, file_name, submitted_at, status, file_url")
    .eq("teacher_id", currentUser.id)
    .is("deleted_at", null)
    .order("submitted_at", { ascending: false })
    .limit(200);

  const tbody = document.getElementById("my-docs-body");
  tbody.innerHTML = "";
  if (!data || data.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-slate-400 italic">Chưa có tài liệu nào được tải lên.</td></tr>`;
    return;
  }

  data.forEach(item => {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-slate-50 transition";
    const safeId = Number(item.id);
    tr.innerHTML = `
      <td class="p-3.5 font-semibold text-slate-700">Tuần ${escapeHTML(item.week_no || "-")}</td>
      <td class="p-3.5 text-slate-600">${item.grade ? "Khối " + escapeHTML(item.grade) : "Toàn trường"}</td>
      <td class="p-3.5 text-slate-600">${escapeHTML(getCategoryLabel(item.category))}</td>
      <td class="p-3.5 font-medium text-slate-900">${escapeHTML(item.title)}</td>
      <td class="p-3.5 text-slate-500">${new Date(item.submitted_at).toLocaleDateString("vi-VN")}</td>
      <td class="p-3.5">
        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${item.status === "approved" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-amber-50 text-amber-700 border border-amber-200"}">
          <span class="w-1.5 h-1.5 rounded-full mr-1.5 ${item.status === "approved" ? "bg-emerald-500" : "bg-amber-500"}"></span>
          ${item.status === "approved" ? "Đã duyệt" : "Chờ duyệt"}
        </span>
      </td>
      <td class="p-3.5 text-right space-x-3">
        ${renderFileActionHtml(item, "Tải về")}
        ${item.status === "pending" && Number.isFinite(safeId) ? `<button onclick="deleteMySubmission(${safeId})" class="text-red-500 hover:underline text-xs font-semibold">Xóa</button>` : ""}
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function deleteSubmissionAndDrive(id, confirmMessage) {
  if (!confirm(confirmMessage)) return false;

  const { data: row, error: fetchErr } = await client
    .from("submissions")
    .select("id, file_url")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !row) {
    alert("Không tìm thấy hồ sơ cần xóa!");
    return false;
  }

  if (isConfidentialStorageUrl(row.file_url)) {
    const privatePath = extractPrivateStoragePath(row.file_url);
    if (privatePath) {
      const { error: rmErr } = await client.storage.from(CONFIDENTIAL_BUCKET).remove([privatePath]);
      if (rmErr) {
        alert("Không thể xóa tệp khỏi kho bảo mật Supabase: " + rmErr.message);
        return false;
      }
    }
  } else {
    const fileId = extractDriveFileId(row.file_url);
    if (fileId) {
      try {
        const { data: { session } } = await client.auth.getSession();
        const formData = new URLSearchParams({
          action: "deleteFile",
          submissionId: String(id),
          fileId: fileId,
          accessToken: session ? session.access_token : ""
        });
        const driveRes = await postToAppsScriptWithRetry(formData, null, 2);
        if (!driveRes.success) {
          alert("Không thể xóa tệp trên Google Drive: " + (driveRes.error || "Lỗi máy chủ"));
          return false;
        }
      } catch (err) {
        alert("Lỗi kết nối Google Drive khi xóa tệp: " + err.message);
        return false;
      }
    }
  }

  let error = null;
  if (userProfile && userProfile.role === "admin") {
    // Admin xóa hồ sơ bằng Soft Delete để giữ vết lịch sử & Audit Log
    const res = await client
      .from("submissions")
      .update({ deleted_at: new Date().toISOString(), deleted_by: currentUser.id })
      .eq("id", id);
    error = res.error;
  } else {
    // Giáo viên xóa bài đang chờ duyệt của chính mình để nộp lại
    const res = await client.from("submissions").delete().eq("id", id);
    error = res.error;
  }
  if (error) {
    alert("Lỗi khi xóa dữ liệu: " + error.message);
    return false;
  }
  return true;
}

async function deleteMySubmission(id) {
  const deleted = await deleteSubmissionAndDrive(
    id,
    "Bạn muốn xóa hồ sơ đang chờ duyệt này (xóa cả trên Google Drive) để nộp lại?"
  );
  if (deleted) {
    loadMySubmissions();
    if (typeof loadFooterStats === "function") loadFooterStats();
  }
}

// 3. Lấy danh sách Kho chung toàn trường
async function loadSharedDocs(subCategory = null, customTitle = null) {
  const titleEl = document.getElementById("shared-folder-title");
  if (titleEl && customTitle) titleEl.innerText = customTitle;

  let query = client.from("submissions")
    .select("id, title, teacher_name, submitted_at, file_url, category")
    .like("storage_path", "00_cong-khai/%")
    .is("deleted_at", null)
    .order("submitted_at", { ascending: false })
    .limit(200);

  if (subCategory) {
    query = query.eq("category", subCategory);
  }

  const { data } = await query;
  const container = document.getElementById("shared-docs-list");
  container.innerHTML = "";
  if (!data || data.length === 0) {
    container.innerHTML = `<div class="text-sm text-slate-400 italic py-4">Hiện chưa có văn bản / biểu mẫu nào trong mục này.</div>`;
    return;
  }

  data.forEach(item => {
    const div = document.createElement("div");
    div.className = "flex justify-between items-center p-3.5 bg-slate-50/80 hover:bg-slate-100/80 rounded-xl border border-slate-200/80 transition";
    div.innerHTML = `
      <div>
        <div class="font-semibold text-slate-800">${escapeHTML(item.title)}</div>
        <div class="text-xs text-slate-400 mt-0.5">Người đăng: ${escapeHTML(item.teacher_name)} • Ngày: ${new Date(item.submitted_at).toLocaleDateString("vi-VN")}</div>
      </div>
      <a href="${safeUrl(item.file_url)}" target="_blank" rel="noopener noreferrer" class="text-xs sm:text-sm bg-white border border-slate-300 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 px-3.5 py-1.5 rounded-xl text-slate-700 font-semibold transition">Tải xuống</a>
    `;
    container.appendChild(div);
  });
}

// 4. Đăng tải biểu mẫu chung (BGH và Nhân viên Văn thư)
async function handleUploadTemplate(e) {
  e.preventDefault();
  if (userProfile.role !== "admin" && userProfile.role !== "clerk") {
    return alert("Bạn không có quyền thực hiện thao tác này!");
  }

  const subCatEl = document.getElementById("template_category");
  const subCat = subCatEl ? subCatEl.value : "bieu-mau";
  const title = document.getElementById("template_title").value.trim();
  const fileInput = document.getElementById("template_file");
  const file = fileInput.files[0];
  const btn = document.getElementById("btn-upload-template");

  if (!title) return alert("Vui lòng nhập tên văn bản / biểu mẫu!");
  const validationError = validateUploadFile(file, ["pdf", "doc", "docx", "xls", "xlsx"]);
  if (validationError) return alert(validationError);

  btn.disabled = true;
  btn.innerText = "Đang tải lên kho chung...";

  try {
    const base64Data = await readFileAsBase64(file);
    const { data: { session } } = await client.auth.getSession();

    const formData = new URLSearchParams();
    formData.append("fileName", file.name);
    formData.append("mimeType", file.type || "application/octet-stream");
    formData.append("fileData", base64Data);
    formData.append("teacherName", userProfile.full_name || "Ban Giám Hiệu");
    formData.append("category", subCat);
    formData.append("isTemplate", "true");
    formData.append("accessToken", session ? session.access_token : "");

    const result = await postToAppsScriptWithRetry(formData, btn);
    if (!result.success) throw new Error(result.error || "Lỗi Google Drive");

    const { error: dbError } = await client.from("submissions").insert({
      teacher_id: currentUser.id,
      teacher_name: userProfile.full_name || "Ban Giám Hiệu",
      department: userProfile.department || "Ban Giám Hiệu",
      category: subCat,
      title: title,
      file_name: file.name,
      file_url: result.fileUrl,
      storage_path: `00_cong-khai/${subCat}/${file.name}`,
      status: "approved"
    });

    if (dbError) {
      await rollbackDriveUpload(result.fileId, session ? session.access_token : "");
      throw new Error("Lỗi lưu Database Supabase (đã thu hồi tệp trên Drive): " + dbError.message);
    }

    alert("Đã đăng tải biểu mẫu lên kho chung thành công!");
    document.getElementById("template_title").value = "";
    fileInput.value = "";
    loadSharedDocs(subCat);
    if (typeof loadFooterStats === "function") loadFooterStats();
  } catch (err) {
    alert("Thông báo lỗi: " + err.message);
    console.error(err);
  } finally {
    btn.disabled = false;
    btn.innerText = "Đăng tải";
  }
}
