/* Personal profile: staff can update only their own name and avatar. */
(function () {
  const { h, panel, pageHead, button, toast, empty } = Hub.ui;

  function avatarPath(url) {
    if (!url) return "";
    try {
      const parsed = new URL(url);
      const marker = "/storage/v1/object/public/avatars/";
      const index = parsed.pathname.indexOf(marker);
      return index >= 0 ? decodeURIComponent(parsed.pathname.slice(index + marker.length)) : "";
    } catch (_) { return ""; }
  }

  Hub.screens.profile = function () {
    const user = Hub.auth.user;
    if (!user) return empty("Your profile is not available. Please sign in again.");
    const name = h("input", { type: "text", value: user.fullName || "", maxlength: "100", autocomplete: "name", "aria-label": "Full name" });
    const email = h("input", { type: "email", value: Hub.session.user && Hub.session.user.email || "", disabled: true });
    const role = h("input", { type: "text", value: Hub.auth.ROLES[Hub.auth.role].label, disabled: true });
    const areaNames = (user.functionalAreaIds || []).map(id => Hub.store.get("functionalAreas", id)?.name).filter(Boolean);
    const areas = h("input", { type: "text", value: areaNames.join(", ") || "Not assigned", disabled: true });
    let selectedFile = null;
    let removeAvatar = false;
    let working = false;
    let photoElement = user.avatarUrl
      ? h("img", { class: "profile-photo", src: user.avatarUrl, alt: "Your profile picture" })
      : h("div", { class: "profile-photo profile-photo-fallback", "aria-label": "No profile picture" }, (user.displayName || "U").slice(0,1).toUpperCase());
    const file = h("input", { class: "profile-upload", type: "file", accept: "image/jpeg,image/png,image/webp", "aria-label": "Choose profile picture" });
    const status = h("p", { class: "muted small", role: "status" }, "JPG, PNG or WebP. Maximum file size: 2 MB.");
    const save = button("Save profile", async () => {
      if (working) return;
      const cleanName = name.value.trim().replace(/\s+/g, " ");
      if (cleanName.length < 2) return toast("Enter your full name.", "bad");
      if (selectedFile && (!["image/jpeg", "image/png", "image/webp"].includes(selectedFile.type) || selectedFile.size > 2 * 1024 * 1024)) {
        return toast("Choose a JPG, PNG or WebP image no larger than 2 MB.", "bad");
      }
      working = true; save.disabled = true; save.textContent = "Saving…";
      let uploadedPath = "";
      try {
        let avatarUrl = removeAvatar ? null : (user.avatarUrl || null);
        if (selectedFile) {
          const extension = selectedFile.type === "image/png" ? "png" : selectedFile.type === "image/webp" ? "webp" : "jpg";
          uploadedPath = user.id + "/" + Date.now() + "." + extension;
          const { error: uploadError } = await Hub.supabase.storage.from("avatars").upload(uploadedPath, selectedFile, {
            cacheControl: "3600", contentType: selectedFile.type, upsert: false
          });
          if (uploadError) throw uploadError;
          const { data } = Hub.supabase.storage.from("avatars").getPublicUrl(uploadedPath);
          avatarUrl = data.publicUrl;
        }
        const patch = { full_name: cleanName };
        if (selectedFile || removeAvatar) patch.avatar_url = avatarUrl;
        const remote = await Hub.repository.updateMyProfile(patch);
        const current = Hub.store.get("users", user.id);
        Hub.store.applyRemote("update", "users", Object.assign({}, current, {
          fullName: remote.full_name, displayName: remote.full_name.trim().split(/\s+/)[0] || "there",
          avatarUrl: remote.avatar_url || ""
        }));
        const oldPath = removeAvatar || selectedFile ? avatarPath(user.avatarUrl) : "";
        if (oldPath && oldPath !== uploadedPath) {
          const { error: removeError } = await Hub.supabase.storage.from("avatars").remove([oldPath]);
          if (removeError) console.warn("Old profile picture could not be cleaned up.", removeError);
        }
        toast("Your profile has been updated.");
        Hub.app.refresh();
      } catch (error) {
        if (uploadedPath) await Hub.supabase.storage.from("avatars").remove([uploadedPath]).catch(() => {});
        toast(error.message || "Your profile could not be saved.", "bad");
      } finally {
        working = false;
        if (document.body.contains(save)) { save.disabled = false; save.textContent = "Save profile"; }
      }
    }, { kind: "primary" });
    file.addEventListener("change", () => {
      const chosen = file.files && file.files[0];
      if (!chosen) return;
      if (!["image/jpeg", "image/png", "image/webp"].includes(chosen.type) || chosen.size > 2 * 1024 * 1024) {
        file.value = ""; selectedFile = null;
        status.textContent = "That file is not supported. Choose JPG, PNG or WebP up to 2 MB.";
        return;
      }
      selectedFile = chosen; removeAvatar = false;
      const preview = URL.createObjectURL(chosen);
      photoElement.replaceWith(h("img", { class: "profile-photo", src: preview, alt: "Selected profile picture preview" }));\n      photoElement = document.querySelector(".profile-photo");
      status.textContent = chosen.name + " is ready to upload when you save.";
    });
    const remove = button("Remove picture", () => {
      selectedFile = null; file.value = ""; removeAvatar = true;
      photoElement.replaceWith(h("div", { class: "profile-photo profile-photo-fallback" }, (user.displayName || "U").slice(0,1).toUpperCase()));\n      photoElement = document.querySelector(".profile-photo");
      status.textContent = "Your picture will be removed when you save.";
    }, { kind: "small" });
    return [
      pageHead("My Profile", "Manage your personal details and profile picture."),
      panel("Profile picture", [
        h("div", { class: "profile-layout" }, photoElement,
          h("div", null, file, h("div", { class: "actions" }, remove))),
        status
      ]),
      panel("Personal details", [
        h("div", { class: "form" },
          h("label", { class: "field wide" }, "Full name", name),
          h("label", { class: "field wide" }, "Email address", email),
          h("label", { class: "field" }, "Role", role),
          h("label", { class: "field" }, "Functional area(s)", areas)),
        h("p", { class: "muted small" }, "Your email, role, account status and functional-area access are managed by the Department Head."),
        h("div", { class: "actions" }, save)
      ])
    ];
  };
})();
