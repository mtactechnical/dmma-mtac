//DATABASE SYSTEM PRISM
/* global supabase */

// --- 1. SUPABASE CONFIGURATION ---
const SUPABASE_URL = 'https://xblpzpabthcpimziqjor.supabase.co';
// Replace with your actual anon key from Supabase Dashboard -> Settings -> API
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhibHB6cGFidGhjcGltemlxam9yIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTk5NjksImV4cCI6MjEwNTYzNTk2OX0.C2XJwS7Zk1MSS8ktbEO7d9eEr_RVAx0bo9qfzkzdlzM'; 


const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
window.supabase = db;

// --- 2. GLOBAL STATE ---
let isAdminMode = false;

let courses = [];

async function loadCoursesFromDatabase() {
    try {
        const { data, error } = await db
            .from('Course')
            .select('*')
            .order('order_index', { ascending: true });

        if (error) {
            console.error('Supabase fetch error:', error);
            return;
        }

        // Update global array so existing renderers can use it
        courses = data || [];
        console.log('Courses loaded from Supabase:', courses);

        // Call UI renderers
        if (typeof renderCourses === 'function') renderCourses();
        if (typeof renderScheduleTab === 'function') renderScheduleTab();
    } catch (err) {
        console.error('Database connection failed:', err);
    }
}

window.onload = async function () {
    await loadCoursesFromDatabase();
    if (typeof renderGallery === 'function') renderGallery();
    if (typeof initScheduleInputs === 'function') initScheduleInputs();
};

// --- 4. ADMIN SAVE COURSE HANDLER ---
async function handleSaveCourse(e) {
  e.preventDefault();

  // Extract Form Values
  const id = document.getElementById('editing-course-id').value;
  const title = document.getElementById('course-title').value.trim();
  const duration = document.getElementById('course-duration').value.trim();
  const rawFee = document.getElementById('course-fee') ? document.getElementById('course-fee').value.trim() : '';
  const gradFeeInput = document.getElementById('course-grad-fee');
  const rawGradFee = gradFeeInput ? gradFeeInput.value.trim() : '';
  const googleFormUrl = document.getElementById('course-form-url').value;
  const gradFormUrl = document.getElementById('course-grad-url') ? document.getElementById('course-grad-url').value : '';

  const categorySelect = document.getElementById('course-category');
  const category = categorySelect ? categorySelect.value : 'stcw';

  // Format Fees
  const fee = rawFee ? (rawFee.startsWith('₱') ? rawFee : `₱${rawFee}`) : '₱0.00';
  const gradFee = rawGradFee ? (rawGradFee.startsWith('₱') ? rawGradFee : `₱${rawGradFee}`) : '';

  // Extract Schedules
  const scheduleInputs = document.querySelectorAll('.course-schedule-item');
  const schedules = Array.from(scheduleInputs)
    .map(input => input.value.trim())
    .filter(val => val.length > 0);

  // Construct Payload
  const payload = {
    title,
    duration,
    category,
    fee,
    gradFee,
    googleFormUrl,
    gradFormUrl,
    schedules
  };

  try {
    let savedId = id ? parseInt(id) : null;

    if (id) {
      // UPDATE Supabase
      const { error } = await db
        .from('Course')
        .update(payload)
        .eq('id', savedId);

      if (error) throw error;

      document.getElementById('editing-course-id').value = '';
      document.getElementById('course-submit-btn').textContent = 'Publish Course';
      await showAlert('Course details successfully updated!', 'success');

    } else {
      // INSERT Supabase
      const { data, error } = await db
        .from('Course')
        .insert([payload])
        .select();

      if (error) throw error;
      if (data && data[0]) savedId = data[0].id;
      await showAlert('Course successfully published!', 'success');
    }

    const updatedCourseObj = { id: savedId, ...payload };

    // --- STEP A: Update main `courses` array IN PLACE (keeps original order for Schedules tab) ---
    const courseIndex = courses.findIndex(c => c.id == savedId);
    if (courseIndex !== -1) {
      courses[courseIndex] = updatedCourseObj;
    } else {
      courses.push(updatedCourseObj);
    }

    // --- STEP B: Push updated course to front of `featuredCourses` ONLY (for Home Page) ---
    const featIndex = featuredCourses.findIndex(c => c.id == savedId);
    if (featIndex !== -1) {
      featuredCourses.splice(featIndex, 1);
    }
    featuredCourses.unshift(updatedCourseObj);

    // --- STEP C: Reset Form & Update ONLY Home Page UI ---
    document.getElementById('course-form').reset();
    if (typeof initScheduleInputs === 'function') {
      initScheduleInputs(['']);
    }

    // Refresh Grids (Home Page updates, Schedule Tab remains untouched)
    renderCourses();

  } catch (err) {
    await showAlert('Database error: ' + err.message, 'danger');
    console.error('Supabase write error:', err);
  }
}




// --- ADMIN & GOOGLE OAUTH CONFIGURATION ---
const ALLOWED_ADMIN_EMAILS = [
  "mtac.it@dmmacsp.edu.ph",
  "mtac.technical-staff-ii@dmmacsp.edu.ph",
  "ardomtac@dmmacsp.edu.ph",
  "sabrido.rt@dmmacsp.edu.ph"
  
];

// --- AUTH STATE LISTENER & SESSION INITIALIZATION ---
document.addEventListener("DOMContentLoaded", async () => {
  // Listen for login/logout state changes across tabs or OAuth redirects
  db.auth.onAuthStateChange((event, session) => {
    handleUserViewState(session);
  });

  // Check initial session state on page load
  const { data: { session } } = await db.auth.getSession();
  handleUserViewState(session);
});

// --- MAIN ROUTING LOGIC ---
function handleUserViewState(session) {
  const loginBtn = document.getElementById("loginBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const adminBtn = document.getElementById("admin-tab-btn");

  if (session && session.user) {
    const userEmail = session.user.email?.toLowerCase().trim();

    // 1. ALL LOGGED-IN USERS (Admin or Regular Client):
    // Hide Google Login, show Logout button
    if (loginBtn) {
      loginBtn.style.setProperty("display", "none", "important");
      loginBtn.classList.add("is-hidden");
    }
    if (logoutBtn) {
      logoutBtn.style.setProperty("display", "inline-flex", "important");
      logoutBtn.classList.remove("is-hidden");
    }

    // 2. CHECK AUTHORIZATION FOR ADMIN vs STANDARD CLIENT
    if (ALLOWED_ADMIN_EMAILS.includes(userEmail)) {
      console.log("Authorized Admin logged in:", userEmail);
      
      // Reveal Edit Mode button in navbar
      if (adminBtn) {
        adminBtn.style.setProperty("display", "inline-flex", "important");
        adminBtn.classList.remove("is-hidden", "hidden");
      }

      // Reveal all admin portal elements
      const adminElements = document.querySelectorAll(".admin-only");
      adminElements.forEach(el => el.classList.remove("hidden"));

      // Route admin directly to the Admin Panel tab
      if (typeof switchTab === 'function') {
        switchTab('admin-tab');
      }
    } else {
      console.log("Standard client logged in (for forms/enrollment):", userEmail);

      // Hide Edit Mode button and Admin sections from non-admin users
      if (adminBtn) {
        adminBtn.style.setProperty("display", "none", "important");
        adminBtn.classList.add("is-hidden");
      }

      const adminElements = document.querySelectorAll(".admin-only");
      adminElements.forEach(el => el.classList.add("hidden"));

      // Stay on/redirect standard clients to standard site tabs (Home/Trainings)
      if (typeof switchTab === 'function') {
        // If they were on the admin tab, send them home
        const currentTab = document.querySelector('.tab-content.active')?.id;
        if (currentTab === 'admin-tab') {
          switchTab('home-tab');
        }
      }
    }
  } else {
    // Unauthenticated Public View
    enablePublicView();
  }
}

// --- PUBLIC VIEW RESET ---
function enablePublicView() {
  const loginBtn = document.getElementById("loginBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const adminBtn = document.getElementById("admin-tab-btn");

  // Show Google Login, hide Logout & Edit Mode
  if (loginBtn) {
    loginBtn.style.setProperty("display", "inline-flex", "important");
    loginBtn.classList.remove("is-hidden");
  }
  if (logoutBtn) {
    logoutBtn.style.setProperty("display", "none", "important");
    logoutBtn.classList.add("is-hidden");
  }
  if (adminBtn) {
    adminBtn.style.setProperty("display", "none", "important");
    adminBtn.classList.add("is-hidden", "hidden");
  }

  // Hide all admin controls
  const adminElements = document.querySelectorAll(".admin-only");
  adminElements.forEach(el => el.classList.add("hidden"));
}

// --- AUTHENTICATION ACTION HANDLERS ---
async function handleGoogleLogin() {
  const { error } = await db.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + window.location.pathname
    }
  });
  if (error) console.error("Google Login failed:", error.message);
}

async function handleLogout() {
  await db.auth.signOut();
  enablePublicView();
  if (typeof switchTab === 'function') {
    switchTab('home-tab');
  }
  window.location.reload();
}

window.handleGoogleLogin = handleGoogleLogin;
window.handleLogout = handleLogout;



//HAMBURGER TOGGLE FIX
document.addEventListener("DOMContentLoaded", async () => {
  // Check auth state safely
  try {
    if (typeof checkUserSession === "function") {
      await checkUserSession();
    }
  } catch (error) {
    console.error("Auth session check failed:", error);
  }

  // --- HAMBURGER MENU TOGGLE ---
  const hamburgerBtn = document.getElementById("hamburger-btn");
  const navMenu = document.querySelector(".nav-links");

  if (hamburgerBtn && navMenu) {
    hamburgerBtn.addEventListener("click", () => {
      navMenu.classList.toggle("active");
      hamburgerBtn.classList.toggle("open");
    });
  }
});

async function checkUserSession() {
  const { data, error } = await supabase.auth.getSession();
  
  if (error) {
    console.warn("Supabase session error:", error.message);
    return null;
  }

  if (data && data.session) {
    // User is logged in
    return data.session;
  }

  return null;
}



// 3D CAROUSEL CARD STYLE HOME PAGE
document.addEventListener('DOMContentLoaded', () => {
  const cards = document.querySelectorAll('.coverflow-card');
  const dots = document.querySelectorAll('.carousel-dots .dot');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  
  let currentIndex = 0;

  function updateCoverflow() {
    cards.forEach((card, index) => {
      card.className = 'coverflow-card'; // reset classes

      if (index === currentIndex) {
        card.classList.add('active');
      } else if (index === (currentIndex - 1 + cards.length) % cards.length) {
        card.classList.add('prev');
      } else if (index === (currentIndex + 1) % cards.length) {
        card.classList.add('next');
      } else if (index === (currentIndex - 2 + cards.length) % cards.length) {
        card.classList.add('far-prev');
      } else {
        card.classList.add('far-next');
      }
    });

    // Update Dots Indicator
    dots.forEach((dot, index) => {
      dot.classList.toggle('active', index === currentIndex);
    });
  }

  nextBtn.addEventListener('click', () => {
    currentIndex = (currentIndex + 1) % cards.length;
    updateCoverflow();
  });

  prevBtn.addEventListener('click', () => {
    currentIndex = (currentIndex - 1 + cards.length) % cards.length;
    updateCoverflow();
  });

  // Optional: Auto-play every 5 seconds
  setInterval(() => {
    currentIndex = (currentIndex + 1) % cards.length;
    updateCoverflow();
  }, 5000);
});

//GALLERY GRID IMAGES DYNAMIC SCROLL / NEXT
document.addEventListener("DOMContentLoaded", () => {
  const galleryGrid = document.getElementById("gallery-grid");
  const lightbox = document.getElementById("gallery-lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxCaption = document.getElementById("lightbox-caption");
  const closeBtn = document.querySelector(".lightbox-close");
  const prevBtn = document.getElementById("lightbox-prev");
  const nextBtn = document.getElementById("lightbox-next");

  if (!galleryGrid || !lightbox) return;

  let galleryImages = [];
  let currentIndex = 0;

  function updateLightbox(index) {
    if (!galleryImages.length) return;
    currentIndex = index;
    const selectedImg = galleryImages[currentIndex];

    // Safely sets full image source (Data URLs/Base64 or server paths uploaded via Admin)
    if (lightboxImg) lightboxImg.src = selectedImg.src;

    // Grab text from parent .gallery-card paragraph or image alt attribute
    const parentCard = selectedImg.closest(".gallery-card") || selectedImg.parentElement;
    const captionText = parentCard ? parentCard.querySelector("p")?.innerText : "";
    
    if (lightboxCaption) {
      lightboxCaption.innerText = captionText || selectedImg.alt || "Gallery Image";
    }
  }

  // EVENT DELEGATION: Listens to clicks on images added dynamically via Admin Mode
  galleryGrid.addEventListener("click", (e) => {
    const clickedImg = e.target.closest("img");
    if (!clickedImg) return;

    // Refresh the image list instantly whenever an image is clicked
    galleryImages = Array.from(galleryGrid.querySelectorAll("img"));
    const index = galleryImages.indexOf(clickedImg);

    if (index !== -1) {
      updateLightbox(index);
      lightbox.classList.add("active");
    }
  });

  // Carousel Next/Previous Controls
  nextBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!galleryImages.length) return;
    currentIndex = (currentIndex + 1) % galleryImages.length;
    updateLightbox(currentIndex);
  });

  prevBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!galleryImages.length) return;
    currentIndex = (currentIndex - 1 + galleryImages.length) % galleryImages.length;
    updateLightbox(currentIndex);
  });

  // Close handlers
  closeBtn?.addEventListener("click", () => lightbox.classList.remove("active"));
  
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) lightbox.classList.remove("active");
  });

  // Keyboard navigation
  document.addEventListener("keydown", (e) => {
    if (!lightbox.classList.contains("active")) return;
    if (e.key === "Escape") lightbox.classList.remove("active");
    if (e.key === "ArrowRight") nextBtn?.click();
    if (e.key === "ArrowLeft") prevBtn?.click();
  });
});


// NAVIGATION BAR FUNCTION HAMBURGER
document.addEventListener('DOMContentLoaded', () => {
  const hamburgerBtn = document.getElementById('hamburger-btn');
  const navMenu = document.getElementById('nav-menu');

  if (hamburgerBtn && navMenu) {
    hamburgerBtn.addEventListener('click', () => {
      navMenu.classList.toggle('active');
    });

    // Close menu when a navigation item is tapped
    document.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', () => {
        navMenu.classList.remove('active');
      });
    });
  }
});


window.onload = function () {
    loadCoursesFromDatabase();
    renderGallery();
    initScheduleInputs();
};

window.onload = async function () {
    await loadCoursesFromDatabase();
    await loadGalleryFromDatabase();
};



// TAB SWITCHER
function switchTab(tabId, updateHistory = true) {
  // 1. Hide all sub-landing pages
  const subTabs = document.querySelectorAll('.sub-landing-tab');
  subTabs.forEach(subTab => {
    subTab.classList.add('hidden');
    subTab.style.display = '';
  });

  // 2. Reset and display main tab contents
  const tabs = document.querySelectorAll('.tab-content');
  tabs.forEach(tab => {
    tab.classList.remove('active');
    tab.classList.add('hidden'); // Ensure hidden state is explicitly assigned
    tab.style.display = '';
  });

  // 3. Activate the selected tab section
  const activeTab = document.getElementById(tabId);
  if (activeTab) {
    activeTab.classList.remove('hidden');
    activeTab.classList.add('active');
  }

  // 4. Update active visual state on navbar links
  const navLinks = document.querySelectorAll('.nav-link');
  navLinks.forEach(link => {
    if (link.getAttribute('href') === `#${tabId}`) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });

  // 5. Push entry into browser history if requested
  if (updateHistory && window.location.hash !== `#${tabId}`) {
    history.pushState({ tabId: tabId }, '', `#${tabId}`);
  }

  // Jump to top instantly
  window.scrollTo(0, 0);

  // Remove focus from clicked link
  if (document.activeElement) {
    document.activeElement.blur();
  }

  // 6. FIX: Delay flipbook refresh slightly so browser finishes displaying the tab container
  if (tabId === 'stories-tab') {
    setTimeout(() => {
      initFlipbook();
    }, 150);
  }
}

// Handle Browser Back / Forward button navigation
window.addEventListener('popstate', (event) => {
  const currentHash = window.location.hash.replace('#', '') || 'home-tab';
  switchTab(currentHash, false);
});

// Load correct tab on initial page refresh or direct link opening
window.addEventListener('DOMContentLoaded', () => {
  const initialHash = window.location.hash.replace('#', '') || 'home-tab';
  switchTab(initialHash, false);
});


// Attached click handlers to all navigation links
document.querySelectorAll('.nav-link, a[href^="#"]').forEach(link => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    const targetId = link.getAttribute('href').replace('#', '');

    if (targetId) {
      // 1. Switch the UI tab
      switchTab(targetId, true);

      // 2. Push hash into browser history so Back/Forward buttons activate
      history.pushState({ tabId: targetId }, '', `#${targetId}`);
    }
  });
});



// Passenger Training Course Sub-Landing
function showSubCategory(subLandingId) {
    // 1. Hide ALL main tab containers explicitly
    const tabs = document.querySelectorAll('.tab-content');
    tabs.forEach(tab => {
        tab.classList.remove('active');
        tab.style.display = 'none'; // Forces main tab cards to hide
    });

    // 2. Hide any other sub-landing pages
    const subTabs = document.querySelectorAll('.sub-landing-tab');
    subTabs.forEach(subTab => subTab.classList.add('hidden'));

    // 3. Show target sub-landing page
    const targetSubLanding = document.getElementById(subLandingId);
    if (targetSubLanding) {
        targetSubLanding.classList.remove('hidden');
        targetSubLanding.style.display = 'block'; // Ensures section is displayed
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}


// NOTIFICATION ALERT POPUP MESSAGE)
function showAlert(message, type = 'success') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-alert-modal');
        const msgEl = document.getElementById('custom-modal-message');
        const iconEl = document.getElementById('custom-modal-icon');
        const actionsEl = document.getElementById('custom-modal-actions');

        msgEl.innerText = message;

        // Customize Icon based on event type
        if (type === 'success') {
            iconEl.innerHTML = '<i class="fa-solid fa-circle-check" style="color: #22c55e;"></i>';
        } else if (type === 'danger') {
            iconEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation" style="color: #ff0000;"></i>';
        } else {
            iconEl.innerHTML = '<i class="fa-solid fa-circle-info" style="color: #3b82f6;"></i>';
        }

        // Render OK Button
        actionsEl.innerHTML = `<button id="modal-ok-btn" class="btn-modal-primary">OK</button>`;

        modal.classList.remove('hidden');

        document.getElementById('modal-ok-btn').onclick = () => {
            modal.classList.add('hidden');
            resolve(true);
        };
    });
}

// Show Custom Confirmation Popup (Replaces confirm() for Deletion)
function showConfirm(message) {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-alert-modal');
        const msgEl = document.getElementById('custom-modal-message');
        const iconEl = document.getElementById('custom-modal-icon');
        const actionsEl = document.getElementById('custom-modal-actions');

        msgEl.innerText = message;
        iconEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation" style="color: #ff0000;"></i>';

        // Render Confirm & Cancel Buttons
        actionsEl.innerHTML = `
            <button id="modal-cancel-btn" class="btn-modal-secondary">Cancel</button>
            <button id="modal-confirm-btn" class="btn-modal-danger">Yes, Delete</button>
        `;

        modal.classList.remove('hidden');

        document.getElementById('modal-confirm-btn').onclick = () => {
            modal.classList.add('hidden');
            resolve(true);
        };

        document.getElementById('modal-cancel-btn').onclick = () => {
            modal.classList.add('hidden');
            resolve(false);
        };
    });
}


// SCHEDULE TAB
function goToScheduleAndFocus(courseId) {
  // 1. Activate the Schedule tab
  switchTab('schedule-tab');

  // 2. Scroll smoothly to the target schedule row
  setTimeout(() => {
    const targetCard = document.getElementById(courseId);
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      
      // Brief highlight animation to guide the user's focus
      targetCard.style.transition = 'box-shadow 0.3s ease, border-color 0.3s ease';
      targetCard.style.borderColor = '#f97316';
      targetCard.style.boxShadow = '0 0 15px rgba(249, 115, 22, 0.4)';

      setTimeout(() => {
        targetCard.style.borderColor = '#e2e8f0';
        targetCard.style.boxShadow = '0 4px 15px rgba(0, 0, 0, 0.03)';
      }, 1800);
    }
  }, 100);
}


// Example Tab Switch Handler
document.querySelectorAll('.nav-link, [data-tab]').forEach(tabBtn => {
  tabBtn.addEventListener('click', (e) => {
    const targetTab = e.target.getAttribute('data-tab') || e.target.innerText.toLowerCase();
    
    if (targetTab.includes('schedule')) {
      renderScheduleTab(); // Re-renders schedule view with latest dates/prices from Admin
    }
  });
});



// --- RENDER SCHEDULE TAB (STATIC CATEGORY HEADERS) ---
function renderScheduleTab() {
  const container = document.getElementById('schedule-container') || document.querySelector('.schedule-container');
  if (!container) return;

  const currentCourses = courses || [];

  // Static Category Banners definition
  const categories = [
    { key: 'stcw', title: 'STCW-MARINA TRAINING COURSES' },
    { key: 'inhouse', title: 'IN-HOUSE MARITIME TRAINING COURSES' },
    { key: 'professional', title: 'PROFESSIONAL DEVELOPMENT COURSES' },
    { key: 'passenger', title: 'PASSENGER SHIP COURSES' },
    { key: 'upgrading', title: 'UPGRADING COURSES' }

  ];

  let fullHtml = '';

  categories.forEach(cat => {
    // 1. Add Category Header Banner
    fullHtml += `
      <div class="schedule-category-header">
        <h2>${cat.title}</h2>
        <h2 class="category-divider-title">
      </div>
    `;

    // 2. Filter courses for this category
    const categoryCourses = currentCourses.filter(c => (c.category || 'stcw').toLowerCase() === cat.key);

    if (categoryCourses.length === 0) {
      fullHtml += `<div class="schedule-empty-row"><p>No schedule available for this category.</p></div>`;
    } else {
      // 3. Render course rows inside this category
      const courseRows = categoryCourses.map((course, index) => {
        const datesList = Array.isArray(course.schedules) && course.schedules.length > 0
          ? course.schedules.map(s => `<li>${s}</li>`).join('')
          : '<li>Schedule to be announced</li>';

        const walkInLink = course.googleFormUrl || course.enrollLink || '#';
        const freshGradLink = course.gradFormUrl || course.freshGradLink;

        const walkInPrice = course.fee || '₱0.00';
        const gradPrice = course.gradFee || course.grad_fee;

        let priceBadgesHtml = `<span class="price-badge price-walkin">Non-Alumni: ${walkInPrice}</span>`;

        if (gradPrice) {
            priceBadgesHtml += ` <span class="price-badge price-alumni">DMMA Alumni: ${gradPrice}</span>`;
            }

        let actionButtonsHtml = '';
        if (freshGradLink) {
          actionButtonsHtml = `
            <div class="schedule-card-action dual-btn">
              <button class="btn-enroll-orange" onclick="window.open('${walkInLink}', '_blank')">
                <i class="fa-solid fa-file-signature"></i> Enroll as Non-Alumni
              </button>
              <button class="btn-enroll-navy" onclick="window.open('${freshGradLink}', '_blank')">
                <i class="fa-solid fa-graduation-cap"></i> Enroll as DMMA Fresh Grad
              </button>
            </div>`;
        } else {
          actionButtonsHtml = `
            <div class="schedule-card-action">
              <button class="btn-enroll-orange" onclick="window.open('${walkInLink}', '_blank')">
                <i class="fa-solid fa-file-signature"></i> Enroll Now
              </button>
            </div>`;
        }

        const bgClass = index % 2 === 0 ? 'bg-accent' : 'bg-white';

        return `
          <div class="schedule-card-row ${bgClass}">
            <div class="schedule-card-content">
              <div class="schedule-card-header">
              <div class="price-badges-container">
                          ${priceBadgesHtml}
              </div>
              </div>
              <h3 class="course-title">${course.title || 'Untitled Course'}</h3>
              <p class="course-duration"><i class="fa-regular fa-clock"></i> Duration: ${course.duration || 'N/A'}</p>
              <div class="course-dates">
                <span class="dates-label">Upcoming Dates:</span>
                <ul>${datesList}</ul>
              </div>
            </div>
            ${actionButtonsHtml}
          </div>`;
      }).join('');

      fullHtml += courseRows;
    }
  });

  container.innerHTML = fullHtml;
}

// --- RENDER STANDARD COURSES TAB & ADMIN LIST ---
let featuredCourses = []; // Dedicated list for Home Page Featured section

function renderCourses() {
  const homeGrid = document.getElementById('home-featured-courses');
  const grid = document.getElementById('courses-grid');
  const adminList = document.getElementById('admin-courses-list');

  // HTML generator for grid cards
  const courseCardHtml = (course) => {
    const walkInPrice = course.fee || '₱0.00';
    const gradPrice = course.gradFee || course.grad_fee;

    // Price Badges
    let priceBadgesHtml = `<span class="price-badge price-walkin">Non-Alumni: ${walkInPrice}</span>`;
    if (gradPrice) {
      priceBadgesHtml += ` <span class="price-badge price-alumni">DMMA Alumni: ${gradPrice}</span>`;
    }

    // Enrollment Action Buttons
    const walkInLink = course.googleFormUrl || course.enrollLink || '#';
    const freshGradLink = course.gradFormUrl || course.freshGradLink;

    let actionButtonsHtml = '';
    if (freshGradLink) {
      actionButtonsHtml = `
        <div class="dual-btn" style="display:flex; flex-direction:column; gap:8px; margin-top: 1rem;">
          <button class="btn-enroll-orange" onclick="window.open('${walkInLink}', '_blank')">
            <i class="fa-solid fa-file-signature"></i> Enroll as Non-Alumni
          </button>
          <button class="btn-enroll-navy" onclick="window.open('${freshGradLink}', '_blank')">
            <i class="fa-solid fa-graduation-cap"></i> Enroll as DMMA Fresh Grad
          </button>
        </div>`;
    } else {
      actionButtonsHtml = `
        <a href="${walkInLink}" target="_blank" class="btn btn-primary" style="margin-top: 1rem; width: 100%; text-align: center; display: block;">
          <i class="fa-solid fa-file-pen"></i> Enroll Now
        </a>`;
    }

    return `
      <div class="card">
        <div>
          <div class="card-header" style="margin-bottom: 0.5rem;">
            <div class="price-badges-container">
              ${priceBadgesHtml}
            </div>
          </div>
          <h3>${course.title || 'Untitled Course'}</h3>
          <p class="schedule" style="margin-top: 4px;"><i class="fa-regular fa-clock"></i> Duration: ${course.duration || 'N/A'}</p>
          <div style="font-size:0.8125rem; color:var(--text-muted); margin-bottom:1rem; margin-top: 8px;">
            <strong>Upcoming Dates:</strong>
            ${
              Array.isArray(course.schedules) && course.schedules.length > 0
                ? course.schedules.map(s => `<div style="margin-top:2px;">• ${s}</div>`).join('')
                : '<div style="margin-top:2px;">• Schedule to be announced</div>'
            }
          </div>
        </div>
        ${actionButtonsHtml}
      </div>`;
  };

  // 1. RENDER HOME FEATURED (Uses featuredCourses list first, falls back to main list)
  if (homeGrid) {
    const listToRender = featuredCourses.length > 0 ? featuredCourses : courses;
    homeGrid.innerHTML = listToRender.slice(0, 2).map(courseCardHtml).join('');
  }

  // 2. RENDER TRAININGS TAB GRID
  if (grid) {
    grid.innerHTML = courses.map(courseCardHtml).join('');
  }

  // 3. RENDER ADMIN LIST
  if (adminList) {
    adminList.innerHTML = courses.map(c => `
      <div class="admin-list-item">
        <div class="admin-course-info">
          <strong>${c.title} (${c.duration})</strong>
          <p style="font-size:0.75rem; color:var(--text-muted);">
            Schedules: ${Array.isArray(c.schedules) ? c.schedules.join(' | ') : 'N/A'}
          </p>
        </div>
        <div class="admin-actions">
          <button class="btn btn-secondary btn-sm" onclick="editCourse(${c.id})">
            <i class="fa-solid fa-pen"></i> Edit
          </button>
          <button class="btn btn-danger btn-sm" onclick="deleteCourse(${c.id})">
            <i class="fa-solid fa-trash"></i> Delete
          </button>
        </div>
      </div>
    `).join('');
  }
}


function saveAndSyncCourses() {
  // Save updated array to browser storage
  localStorage.setItem('mtac_courses', JSON.stringify(courses));

  // FORCE ALL VIEWS TO RE-RENDER IMMEDIATELY
  renderScheduleTab(); 
  if (typeof renderFeaturedTrainings === 'function') renderFeaturedTrainings();
  if (typeof renderAdminList === 'function') renderAdminList();
}


// --- ADMIN MULTIPLE SCHEDULE INPUTS LOGIC ---
function initScheduleInputs(existingSchedules = ['']) {
  const listContainer = document.getElementById('schedules-input-list');
  if (!listContainer) return;
  listContainer.innerHTML = '';

  existingSchedules.forEach(sched => {
    addScheduleInputField(sched);
  });
}

function addScheduleInputField(value = '') {
  const listContainer = document.getElementById('schedules-input-list');
  const div = document.createElement('div');
  div.className = 'schedule-item-row';
  div.innerHTML = `
    <input type="text" class="course-schedule-item" placeholder="e.g. September 14 - 18, 2026" value="${value}" required />
    <button type="button" class="icon-btn danger" onclick="this.parentElement.remove()"><i class="fa-solid fa-xmark"></i></button>
  `;
  listContainer.appendChild(div);
}



// --- GALLERY MANAGEMENT ---
// Global array for loaded gallery items
let gallery = [];

// 1. Fetch images from Supabase
async function loadGalleryFromDatabase() {
    try {
        const { data, error } = await db
            .from('Gallery')
            .select('*')
            .order('id', { ascending: false });

        if (error) {
            console.error('Error fetching gallery:', error);
            return;
        }

        gallery = data || [];
        renderGallery();
    } catch (err) {
        console.error('Gallery database error:', err);
    }
}

// 2. Render Gallery for public and admin views
function renderGallery() {
    const grid = document.getElementById('gallery-grid');
    const adminGrid = document.getElementById('admin-gallery-grid');

    if (grid) {
        grid.innerHTML = gallery.map(item => `
            <div class="gallery-card">
                <img src="${item.url}" alt="${item.caption || ''}">
                <p>${item.caption || ''}</p>
            </div>
        `).join('');
    }

    if (adminGrid) {
        adminGrid.innerHTML = gallery.map(item => `
            <div class="thumb-card" style="position: relative;">
                <img src="${item.url}" alt="${item.caption || 'Photo'}">
                
                ${item.isUploading ? `
                    <div class="thumb-loading-overlay">
                        <i class="fa-solid fa-spinner fa-spin"></i>
                    </div>
                ` : `
                    <button class="icon-btn danger" onclick="deletePhoto(${item.id})">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                `}
            </div>
        `).join('');
    }
}

// Function to display the chosen filename in the text box immediately upon selection
function handleFileUpload(e) {
    const file = e.target.files[0];
    if (file) {
        document.getElementById('photo-url').value = file.name;
    }
}

// GALLERY HANDLE UPLOADS
async function handleUploadPhoto(e) {
    if (e) e.preventDefault();

    const urlInput = document.getElementById('photo-url').value.trim();
    const caption = document.getElementById('photo-caption').value.trim();
    const fileInput = document.getElementById('photo-file');
    const submitBtn = e ? e.target.querySelector('button[type="submit"]') : null;
    
    let finalUrl = urlInput;
    let localPreviewUrl = '';

    if (fileInput && fileInput.files[0]) {
        localPreviewUrl = URL.createObjectURL(fileInput.files[0]);
    } else if (!urlInput) {
        alert('Please provide an Image URL or select an image file.');
        return;
    }

    if (submitBtn) submitBtn.disabled = true;

    // 1. Create temporary item with 'isUploading: true' flag
    const tempId = Date.now();
    const tempItem = { 
        id: tempId, 
        url: localPreviewUrl || urlInput, 
        caption: caption,
        isUploading: true 
    };
    
    gallery.unshift(tempItem);
    renderGallery(); // Displays card with spinner overlay instantly!

    try {
        // 2. Upload to Supabase Storage
        if (fileInput && fileInput.files[0]) {
            const file = fileInput.files[0];
            const cleanFileName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, '');
            const filePath = `${Date.now()}_${cleanFileName}`;

            const { data: uploadData, error: uploadError } = await db.storage
                .from('gallery-images')
                .upload(filePath, file);

            if (uploadError) throw new Error('Upload error: ' + uploadError.message);

            const { data: publicUrlData } = db.storage
                .from('gallery-images')
                .getPublicUrl(filePath);

            finalUrl = publicUrlData.publicUrl;
        }

        // 3. Save to Supabase Database
        const { data: insertedData, error: insertError } = await db
            .from('Gallery')
            .insert([{ url: finalUrl, caption: caption }])
            .select();

        if (insertError) throw new Error('Database error: ' + insertError.message);

        // 4. Replace temp item with real record (removes 'isUploading' flag automatically)
        if (insertedData && insertedData[0]) {
            const index = gallery.findIndex(item => item.id === tempId);
            if (index !== -1) {
                gallery[index] = insertedData[0]; // Real data from Supabase
            }
        }

        // Reset inputs
        document.getElementById('photo-url').value = '';
        document.getElementById('photo-caption').value = '';
        if (fileInput) fileInput.value = '';

    } catch (err) {
        alert(err.message || 'An error occurred during upload.');
        console.error(err);
        gallery = gallery.filter(item => item.id !== tempId);
    } finally {
        if (submitBtn) submitBtn.disabled = false;
        renderGallery(); // Re-render gallery: loading spinner disappears, delete icon appears!
    }
}

// Helper Promise to trigger your custom HTML modal
function showCustomConfirm(message) {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-confirm-modal');
        const messageEl = document.getElementById('custom-modal-message');
        const confirmBtn = document.getElementById('custom-modal-confirm');
        const cancelBtn = document.getElementById('custom-modal-cancel');

        if (!modal) {
            resolve(confirm(message)); // Fallback to browser confirm if HTML is missing
            return;
        }

        if (messageEl) messageEl.textContent = message;
        modal.style.display = 'flex';

        confirmBtn.onclick = () => {
            modal.style.display = 'none';
            resolve(true);
        };

        cancelBtn.onclick = () => {
            modal.style.display = 'none';
            resolve(false);
        };
    });
}

// 4. Delete photo from Supabase
async function deletePhoto(id) {
    const isConfirmed = await showCustomConfirm('Are you sure you want to delete this photo?');
    if (!isConfirmed) return;

    try {
        const { error } = await db
            .from('Gallery')
            .delete()
            .eq('id', parseInt(id));

        if (error) {
            alert('Failed to delete image: ' + error.message);
            console.error('Supabase Delete Error:', error);
            return;
        }

        // Refresh gallery
        await loadGalleryFromDatabase();
    } catch (err) {
        console.error('Delete photo error:', err);
    }
}

// Universal Confirmation Modal DELETE MESSAGE POPUP BOX
function showCustomConfirm(message) {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-confirm-modal');
        const messageEl = document.getElementById('custom-modal-message');
        const confirmBtn = document.getElementById('custom-modal-confirm');
        const cancelBtn = document.getElementById('custom-modal-cancel');

        // Fallback to browser confirm if HTML elements are not found
        if (!modal || !confirmBtn || !cancelBtn) {
            console.warn('Custom modal elements not found in HTML. Falling back to native confirm.');
            resolve(confirm(message));
            return;
        }

        if (messageEl) {
            messageEl.textContent = message;
        }

        modal.style.display = 'flex';

        // Clean up event handlers to prevent multiple firings
        confirmBtn.onclick = null;
        cancelBtn.onclick = null;

        confirmBtn.onclick = () => {
            modal.style.display = 'none';
            resolve(true);
        };

        cancelBtn.onclick = () => {
            modal.style.display = 'none';
            resolve(false);
        };
    });
}

// 1. Delete Photo Function
async function deletePhoto(id) {
    console.log('deletePhoto called with ID:', id);
    
    const isConfirmed = await showCustomConfirm('Are you sure you want to delete this photo?');
    if (!isConfirmed) return;

    try {
        const { error } = await db
            .from('Gallery')
            .delete()
            .eq('id', parseInt(id));

        if (error) {
            alert('Failed to delete image: ' + error.message);
            console.error('Supabase Delete Error:', error);
            return;
        }

        await loadGalleryFromDatabase();
    } catch (err) {
        console.error('Delete photo error:', err);
    }
}

// DELETE COURSE IN ADMIN MODE
async function deleteCourse(id) {
    // Show custom red/warning confirm popup
    const confirmed = await showConfirm('Are you sure you want to delete this course permanently?');
    if (!confirmed) return;

    try {
        const { error } = await db
            .from('Course')
            .delete()
            .eq('id', parseInt(id));

        if (error) throw error;

        await showAlert('Course successfully deleted!', 'danger');
        await loadCoursesFromDatabase();

    } catch (err) {
        await showAlert('Failed to delete course: ' + err.message, 'danger');
    }
}

// EDIT COURSE IN ADMIN MODE
function editCourse(id) {
  // 1. Find course in global array by ID
  const course = courses.find(item => item.id == id);
  if (!course) {
    alert('Course not found!');
    return;
  }

  // 2. Populate form fields
  document.getElementById('editing-course-id').value = course.id;
  document.getElementById('course-title').value = course.title || '';
  document.getElementById('course-duration').value = course.duration || '';

  document.getElementById('course-fee').value = course.fee || '';
  
  const gradFeeInput = document.getElementById('course-grad-fee');
  if (gradFeeInput) {
  gradFeeInput.value = course.gradFee || course.grad_fee || '';
  }
  document.getElementById('course-form-url').value = course.googleFormUrl || course.enrollLink || '';
  
  if (document.getElementById('course-grad-url')) {
    document.getElementById('course-grad-url').value = course.gradFormUrl || course.freshGradLink || '';
  }

  // Populate category dropdown field
  const categorySelect = document.getElementById('course-category');
  if (categorySelect) {
    categorySelect.value = course.category || 'stcw';
  }

  // 3. Populate schedule inputs dynamically
  const scheduleDates = Array.isArray(course.schedules) && course.schedules.length > 0
    ? course.schedules
    : [''];

  if (typeof initScheduleInputs === 'function') {
    initScheduleInputs(scheduleDates);
  }

  // 4. Update submit button text to indicate editing mode
  const submitBtn = document.getElementById('course-submit-btn');
  if (submitBtn) submitBtn.textContent = 'Update Course';

  const cancelBtn = document.getElementById('course-cancel-btn');
  if (cancelBtn) cancelBtn.style.display = 'block';

  // 5. Scroll smoothly up to the Admin form
  const formElement = document.getElementById('course-form');
  if (formElement) formElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
}


// Function to clear textboxes and reset form state
function resetCourseForm() {
  const formElement = document.getElementById('course-form');
  if (formElement) formElement.reset();

  // Clear hidden editing ID
  const editingIdInput = document.getElementById('editing-course-id');
  if (editingIdInput) editingIdInput.value = '';

  // Reset schedules to 1 empty input row
  if (typeof initScheduleInputs === 'function') {
    initScheduleInputs(['']);
  }

  // Restore Submit Button text
  const submitBtn = document.getElementById('course-submit-btn');
  if (submitBtn) submitBtn.textContent = 'Publish Course';

  // Hide Cancel Button
  const cancelBtn = document.getElementById('course-cancel-btn');
  if (cancelBtn) cancelBtn.style.display = 'none';
}

// Event listener for Cancel Edit button
document.addEventListener('DOMContentLoaded', () => {
  const cancelBtn = document.getElementById('course-cancel-btn');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', resetCourseForm);
  }
});




// MESSENGER CTA BUBBLE
document.addEventListener('DOMContentLoaded', () => {
    const messengerCta = document.querySelector('.messenger-cta');
    const footer = document.querySelector('footer');

    if (messengerCta && footer) {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    messengerCta.classList.add('icon-only');
                } else {
                    messengerCta.classList.remove('icon-only');
                }
            });
        }, { threshold: 0.15 });

        observer.observe(footer);
    }
});


// TICKET STACK FUNCTION ARRAY
// Dataset with full multi-paragraph seaman stories
const seamanStories = [
  {
    name: "Brian C. Estologa",
    quote: "Every expert was once a beginner. Do not fear mistakes; fear the absence of trying. The harder you fall, the higher you rise.",
    image: "img/stories/brian.png",
    paragraphs: [
      "My journey in the maritime industry is a story of gratitude, hard work, and unwavering determination. Life was not always easy, and there was a time when I struggled to find my true path. I once dreamed of becoming a Law Officer, but fate had different plans for me. Facing that reality felt like a failure at first, but it turned out to be a blessing in disguise. I decided to embrace the maritime world, and that decision changed my life forever. As a proud Company Scholar of Bouvet Shipping Management Corporation, I was blessed with invaluable support that covered my education needs and guided me every step of the way. From my cadetship and training days to my actual deployment, their guidance helped me transition smoothly into becoming a professional seafarer. ",
      "I also owe my competence and confidence to DMMA Maritime Training Center, where I acquired the technical knowledge and practical skills that made me future-ready and capable of handling the challenges of the sea. Behind every achievement stands the unwavering love and encouragement of my family, who are my greatest inspiration and strength. Today, as I sail the oceans and fulfill my duties onboard, I carry with me the discipline, excellence, and values instilled in me. I may have taken a different road than I first planned, but I know now that the sea is truly where I belong. I am committed to growing further in my career and becoming a top-tier officer in the years to come. "
    ]
  },
  {
    name: "D/C Renz Quion Puzon",
    rank: "Master Mariner",
    vessel: "MV Ocean Guardian",
    date: "OCT 2024",
    vesselType: "Container Ship",
    quote: "...and taught me that a ship does not sail with one anchor—teamwork is the real engine of success; the greatest rewards are found beyond the biggest waves.",
    image: "img/stories/renz.png",
    paragraphs: [
      "I started my journey by losing sight of the shore, knowing that the greatest rewards are found beyond the biggest waves. A young boy looking at the horizon, dreaming of distant lands, large ships, and a better life for his family. Despite coming from a humble background with no maritime experience, determined me to become a ship's officer. All of this it started in the classroom at DMMA COLLEGE and DMMA MARITIME TRAINING AND ASSESSMENT CENTER I was driven by a dream of exploring the world and a desire for a challenging, noble profession. The dedication of the instructors and the hands-on practical, simulators helped me turn theoretical knowledge into confidence. ",
      "Life at sea isn’t always calm waters. I faced long periods away from family, demanding workloads, and the need to quickly adapt to a multicultural environment. But these challenges were my greatest teachers. They built my resilience and taught me that a 'ship does not sail with one anchor'—teamwork is the real engine of success. Today, as a Deck Cadet on Panamax Bulk Carrier, I am proud to apply the lessons in safety, leadership, and technical skill I learned early in my training. I am grateful for the solid foundation provided by DMMA MARITIME TRAINING AND ASSESSMENT CENTER. My goal is to continue progressing toward becoming a Officer. ",
      "ABANTE LANG TA BAI, KAY GUBA ATONG ATRAS" 
    ]
  },
  {
    name: "Leigh Mar Melvin Angelo F. Maza",
    rank: "Chief Engineer",
    vessel: "MT Blue Horizon",
    date: "JAN 2025",
    vesselType: "Oil Tanker",
    quote: "What is our biggest room? Room for Improvement",
    image: "img/stories/leighmar.png",
    paragraphs: [
      "The room for improvement is where success is quietly built. This is my seafaring story. As a student way back 2019, everything became a flash right before my eyes. New environment, new people to encounter. Always had a doubt if I “makahalutay bako ani na kursoha kay perti naman ka challenging” I never knew that this uniform holds too much pressure for myself. Fast forward and the time comes as I stepped on to the ship’s gangway for the first time. All I am thinking that time is “mao najud ni, makaya lage salig lang” ",
      "During my days at sea, as a cadet “di jud malikayan na permi ko makasab an, masungugan ug matripan, permi mapressure everytime pangutan on sa opisyal” this is one of my biggest challenges na ma face nako everyday na permi nako huna hunaon “How can I become better tomorrow by learning from the lessons of yesterday? Kay permi lage ta makapiso sa kauban. As I sailed for more than a year, “dako kaayu kog pasalamat and daghan kog natun an” regarding self improvement.",
      "There are days na palpak jud but it doesn’t define of who we are. Tao lang ta, dili ta perfect kaya naa tay gina ingon na “what is our biggest room? Room for improvement” My journey in seafaring is not perfect, but a roller coaster which we can go with the flow. No matter hadlok siya na dalan, basta naa kay kakayahan na mupadayun, maabot rajud na. Enjoy and trust the process because it molds and boost our better selves."
    ]
  },
  {
    name: "Jason R. Estremos",
    rank: "Master Mariner",
    vessel: "MV Ocean Guardian",
    date: "OCT 2024",
    vesselType: "Container Ship",
    quote: "I understand that success is not about how quickly you achieve your goals, but how you endure the journey",
    image: "img/stories/jason.png",
    paragraphs: [
      "My journey in the maritime field was not easy. Like many aspiring seafarers, I had big dreams, but the path toward them tested my patience and strength. I remember applying to many companies, hoping that one of them would give me the opportunity I had been working so hard for. Unfortunately, rejection became something I faced again and again. It reached a point where I felt so down, questioning myself because I was always the one not chosen. ",
      "Despite the disappointment, I held on to my goal. I continued improving myself, learning, and staying focused on why I started this journey in the first place. Then, during my very last year at DMMA, as a 3rd-year student, something finally changed. When I least expected it, TORM Shipping gave me a chance to be part of their team. That moment reminded me that all the rejections were not the end of my story—they were simply preparing me for the right opportunity. Going onboard a ship was another chapter of growth. Life at sea was challenging—long hours, demanding tasks, and being away from family—but it was also where I truly discovered my strength and discipline. Every day onboard taught me responsibility, teamwork, and resilience. I learned how important it is to stay focused, to trust your training, and to support your fellow crew members. There were moments of exhaustion, but also moments of pride—especially when I realized I was living the dream I once thought was out of reach. Looking back, I understand that success is not about how quickly you achieve your goals, but how you endure the journey. Rejections may slow you down, but they do not define your future. What matters is your perseverance, your willingness to keep going even when things feel uncertain. To anyone who is still waiting for their chance: don’t give up. Your time will come, just like mine did. Keep pushing forward, believe in yourself, and trust that every setback is leading you to something better. "
    ]
  },
  {
    name: "Peter John Magsayo",
    quote: "The training center taught me the importance of teamwork, discipline, communication and quick  decision making , which are all essential qualities of a competent seafarer",
    image: "img/stories/peter.png",
    paragraphs: [
      "My journey as a seafarer began when I entered school as a regular student during the pandemic school year. During that time, internet connection became one of my biggest challenges because I lived in an uphill area where the signal was very unstable.However,this difficulty did not become a hindrance for me to quit my maritime journey.When face to face classes resumed, I became active in different school organizations. I also became an ROTC officer and served as the Deputy Commander, which helped me develop leadership, discipline, and responsibility. Despite financial difficulties, I continued my studies while working in order to support my needs and education.Those experiences taught me the value of hard work, perseverance, and dedication.",
      "Eventually, I became part of the V.Ships company, which gave me the opportunity to work onboard their vessels as an aspiring Engine Cadet.At first, I felt nervous and uncertain because everything was new to me the environment, the people, and the technical responsibilities involved in working onboard a ship. However, the training center became the foundation of my growth and helped me build confidence in myself.",
      "During my training, I gained valuable knowledge and practical skills that prepared me for real life situations at sea. The instructors provided quality education and hands on training in engine operations, firefighting, survival techniques, pollution prevention, and emergency response. The training also emphasized the importance of following international maritime regulations, especially safety procedures and protocols onboard. The training center taught me the importance of teamwork, discipline, communication, and quick decision making, which are all essential qualities of a competent seafarer.",
      "There were times when challenges tested my abilities, especially during emergency drills and demanding work schedules. However, the training center had already prepared me mentally and physically to handle pressure and adapt to life at sea. Because of the lessons and experiences I gained, I became more confident and prepared to perform my duties onboard and got very good recommendations from my senior engineers.",
      "Looking back on my journey, I can proudly say that the training center played a very important role in shaping me into a qualified and confident seafarer.As an Engine Cadet, I may still be at the beginning of my journey, but I am motivated to continue learning, improving myself, and becoming a successful marine engineer in the future. It was also a good experience to fulfill my childhood dream to visit America and different country in Asia. "
    ]
  },
  {
    name: "Jolina C. Galagaran",
    quote: "Don't be afraid to dream big and take risks,if you succeed you'll be happy,and if you fail you'll be smarter",
    image: "img/stories/jolina.png",
    paragraphs: [
      "Growing up I never dreamed, not even once of becoming a seafarer, I only wanted to become a civil engineer. However, life leads me to take different path and that is to become a seafarer. Even through uncertainty and doubts and what if's, I took the risk and disregard what other people have told me regarding my choice. They would even say 'Ayaw kuhaa ana nga kurso kay walay mo backer nimo'. Yes thats right, as a first seafarer in the family, I don't have any background about this career, the only thing that I had that time when I decided to take maritime course was my faith and determination.",
      "As one of the many hundreds of maritime students, I am lucky enough to be part of a cadetship program of V.SHIP/V.GROUP. I am thankful for all the trainings and practical skills I learned from DMMA Maritime Training and Assessment Center which helped me to prepare myself for all the challenges at sea. Today as I started to fulfill my dream, I always carry the discipline,courage and determination inside of me. Even if there are many challenges that I may encounter, I will not stop until I achieve my goal of becoming an officer, with the help of our almighty God. "
    ]
  },
  {
    name: "Christian Paul Diangalon",
    quote: "As the sea tests every sailor, challenges shape every cadet into a stronger and wiser mariner.",
    image: "img/stories/christian.png",
    paragraphs: [
      "My journey as a deck cadet has been both challenging and rewarding. During my training and onboard experience, I learned the importance of discipline, teamwork, and responsibility at sea. I gained practical knowledge in navigation, cargo operations, safety procedures, and ship maintenance while working closely with officers and crew members. Life onboard taught me how to adapt to different situations, stay calm under pressure, and continuously improve my skills. This experience strengthened my passion for the maritime industry and motivated me to become a competent and responsible future deck officer.",
      "As the sea tests every sailor, challenges shape every cadet into a stronger and wiser mariner."
    ]
  },
  {
    name: "Herald Jay Bambalan",
    quote: "but always trust the process because one day you will realize that the things that make you cry today will be the cause of your smile tomorrow...",
    image: "img/stories/herald.png",
    paragraphs: [
      "Through the training you will understand the importance of preparedness. Onboard you will encounter different situations and emergencies that need to be rectified before they will escalate because onboard safety is always your first priority.",
      "Working onboard, you are going to deal with stress, work pressure, and lack of sleep, but always trust the process because one day you will realize that the things that make you cry today will be the cause of your smile tomorrow."
    ]
  },
  {
    name: "John Lyod Calawigan",
    quote: "They taught me that even on an old ship, a strong crew can handle anything. That first ship was my classroom of hard knocks; I realize the that old ship tested me, the second ship rewarded me.",
    image: "img/stories/john lyod.png",
    paragraphs: [
      "My life at sea started on November 10, 2024. To be honest, it was a rough start. I was assigned to my first vessel, an old ship that seemed to have a new problem every single day. There were times when the work felt endless and the troubles were exhausting. But I wasn't alone. My Filipino colleagues became my family. They taught me that even on an old ship, a strong crew can handle anything. That first ship was my 'classroom of hard knocks,' and it’s where I truly learned the value of teamwork.When I moved to my second vessel to finish my cadetship, everything changed. I wasn't the 'clueless' new guy anymore. I brought all the technical skills I learned at DMMA College of Southern Philippines and the grit I gained from my first ship. ",
      "I worked hard to keep the ship running smoothly, proving to every nationality on board that a Filipino seafarer is both highly skilled and full of heart. My hard work didn't go unnoticed. By the end of that contract, I received my official recommendation. It was the proudest moment of my journey so far. It proved that the lessons from my training center work in the real world.Looking back on this one-year journey, I realize that the old ship tested me, the second ship rewarded me, and my Filipino brothers supported me through it all. I’m not just a sailor; I’m a competent seafarer who leads with kindness and skill."
    ]
  },
  {
    name: "Geo Suerte",
    quote: "It doesn’t matter how long it takes, as long as it progresses.",
    image: "img/stories/geo.png",
    paragraphs: [
      "Growing up in a broken household, he carried burdens that no child should bear. With absent parents, he became the anchor for his siblings, forced to mature before his time. Financial struggles demanded sacrifices—dreams postponed, personal needs ignored—all for the sake of keeping the family afloat. ",
      "The sail was never smooth. Each day felt like a walk through uncertainty, with worries pressing down like heavy waves. Perseverance became his compass. Doubts from others, neglect from those who were supposed to guide him, and the absence of support could have crushed his spirit. Yet, he remained steadfast.",
      "Life was not always kind, but he held onto faith. In moments of weakness, he reminded himself of the greatness of God’s plan—a plan bigger than his pain, stronger than his struggles. Resilience became his quiet rebellion, his way of proving that progress is not measured by speed but by endurance.",
      "His journey is also a testament to the power of a mother’s love—a love that, even in brokenness, gave him strength to endure and courage to keep moving forward. And so, his story stands as proof: no matter how long it takes, as long as he keeps progressing, he is becoming the person he was meant to be."
    ]
  },
  {
    name: "Datu Nor Antao",
    quote: "Whether I win or learn, my attitude matters all the time. It may be underestimated by those who are more skilled and intelligent, yet a positive attitude turns problems into opportunities.",
    image: "img/stories/datu nor.png",
    paragraphs: [
      "Time flies for everyone. Looking back to the old days, submitting applications and applying for company selection was not easy. I submitted my resume daily to the office, even though there was no guarantee of being chosen, and even when there were no available openings from shipping companies.",
      "I failed many times, but I never gave up and I have no regrets. I kept doing it, even though printing and making copies were quite expensive for a student. I did all this because I wanted to make my dreams come true to become the first person in my family to finish college And I did it. ",
      "My journey was not smooth and easy, yet it led me to where I am today: visiting many different countries and earning the trust of my colleagues.Whether the clock ticks slowly or fast, challenges remain the same, whether the work is hard or not. I believe everything I start has its finish line.",
      "Whether I win or learn, my attitude matters all the time. It may be underestimated by those who are more skilled and intelligent, yet a positive attitude turns problems into opportunities. It guides how I handle difficulties, especially in getting along with others of different personalities and nationalities. In our career, it has a greater impact than anything else, helping me reach the place I aim for. "
    ]
  },
  {
    name: "Leann Jainah Mari T. Uriarte",
    quote: "The roughest seas do not come to destroy you—they come to teach you how to sail toward your dreams with strength, humility, and courage.",
    image: "img/stories/leann.png",
    paragraphs: [
      "I was once just a student with a dream bigger than my fears. As a hospitality student, I always imagined myself working in places where excellence, discipline, and passion meet. I knew the road would never be easy, but I also knew I was never alone. I was blessed with parents who supported me in every possible way. They became my strength whenever I doubted myself. My sister was always beside me too—encouraging me during the moments when I felt like giving up.",
      "Because of them, I learned how to fight quietly and work hard consistently. I carried their sacrifices with me every day, reminding myself that failure was not an option. I wanted to make them proud. I wanted every sacrifice they made to be worth it.",
      "In 2024, I finally graduated.Holding my diploma felt surreal. It was more than just a piece of paper—it was proof of every prayer, every struggle, every breakdown, and every sleepless night I survived. But graduation was not the end of my journey. In many ways, it was only the beginning.",
      "After graduation, I worked as a mess woman onboard. Life at sea was far from easy. The rough seas tested not only my physical strength but also my patience, discipline, and character. There were days when exhaustion felt heavier than the waves outside. I missed home, family gatherings, and simple moments with the people I love.",
      "The ocean has a way of humbling you. It teaches you that dreams are not achieved overnight. Sometimes, before reaching the destination you prayed for, life will place you in uncomfortable situations to prepare you for greater responsibilities. The rough seas reminded me that no matter how educated or ambitious you are, you must remain grounded, hardworking, and willing to learn.",
      "I realized that chasing dreams requires more than talent. It requires sacrifice, consistency, and courage. There will be days when nobody notices your hard work, when you feel left behind, and when quitting seems easier. But success is built during those silent battles—the moments when you continue despite being tired, afraid, or uncertain. To anyone chasing their dreams: never be ashamed of starting small. Every successful person once stood exactly where you are now—confused, struggling, and trying to survive. Trust the process. Learn from every hardship. Stay humble during the storms because they are shaping you into the person your dreams require you to become.",
      "Today, I still carry the same dream in my heart. Maybe the journey is longer than I expected, but I know I am moving forward one step at a time. And as long as I keep believing, working hard, and remembering why I started, I know I will eventually reach the life I once only dreamed about."
      
    ]
  },
  {
    name: "Jophet Sadava",
    quote: "My training experience at DMMA MTAC became one of the most important parts of my journey. Life onboard taught me many lessons about sacrifice and perseverance. Every successful journey starts with courage and determination",
    image: "img/stories/jophet.png",
    paragraphs: [
      "My maritime journey began with a simple dream to become successful in the industry and make my family proud. As a student of DMMA College of Southern Philippines taking up Bachelor of Science in Marine Transportation (BSMT), I knew that the path would not be easy, but I remained focused on my goals.",
      "My training experience at DMMA MTAC became one of the most important parts of my journey. The training helped me improve my knowledge, discipline, confidence, and readiness for real onboard responsibilities. Through the guidance of the instructors and staff, I learned valuable lessons that prepared me for the challenges of the maritime profession.",
      "After graduating in 2024, I immediately continued completing my maritime trainings and certifications to prepare for better opportunities in the industry. Even though I am still at the beginning of my career, I continue to work hard, stay patient, and believe in the process. Every challenge motivates me to become stronger and more determined.",
      "Life onboard taught me many lessons about sacrifice and perseverance. There were times when I only had 3 hours of sleep because of duties and responsibilities onboard, but surprisingly, it still made me happy because I knew I was living the dream I once prayed for. Those experiences helped me become mentally strong, disciplined, and more passionate about my chosen career.",
      "My biggest inspiration is all OFW's who continue to sacrifice and work hard for their families despite the distance, exhaustion, and challenges they face abroad. Their determination and love for their families inspire me to keep striving and never give up on my dreams.",
      "Coming from a simple life, my dream is not only to become a successful officer onboard someday, but also to give back to my parents for all their sacrifices and support. Their hard work inspires me to keep moving forward no matter how difficult the journey becomes.",
      "Today, I continue building my experience and pursuing my goals in the maritime field with faith, perseverance, and dedication. I am grateful to DMMA MTAC for becoming part of my growth and helping shape me into the person I am today.",
      "To all aspiring seafarers, trust the process, keep learning, and never give up on your dreams. Every successful journey starts with courage and determination."
    ]
  },
  {
    name: "Joshua Flores",
    quote: "Life at sea is very hard, especially for a cadet. The beginning is always the hardest because everything is new, and every lesson comes with effort. Yet those difficult first steps build the knowledge, discipline, and character needed to become a successful marine engineer. ",
    image: "img/stories/joshua.png",
    paragraphs: [
      "As an engine cadet, my first days at sea were nothing like I imagined. The engine room was hot, noisy, and filled with machinery that seemed impossible to understand. Every day started early and ended late. I spent hours cleaning equipment, carrying tools, and learning from officers who expected me to work hard and pay attention.",
      "There were times when I felt exhausted and homesick. The ship never stopped moving, and neither did the work. Mistakes felt heavy, and every task seemed difficult. I often wondered if I was good enough for life at sea.",
      "But with each passing day, I learned something new. I became familiar with the engines, gained confidence in my duties, and adapted to the demanding routine. The challenges that once seemed overwhelming slowly became manageable.",
      "Looking back, I realized that the hardships were not obstacles they were part of the journey that made me stronger."
    ]
  },
];

let currentTicketIndex = 0;

function renderTicketStack() {
  const container = document.getElementById("ticket-stack-container");
  if (!container) return;
  
  container.innerHTML = "";

  seamanStories.forEach((item, index) => {
    const ticketElement = document.createElement("div");
    ticketElement.className = "ticket";
    ticketElement.setAttribute("data-index", index);

    ticketElement.innerHTML = `
      <!-- Left Photo Column -->
      <div class="left">
        <div class="image" style="background-image: url('${item.image}');"></div>
      </div>

      <!-- Center Content Column -->
      <div class="ticket-info">
        <div class="ticket-header">MTAC STORIES</div>
        <div class="show-name">
          <h1>${item.name}</h1>
        </div>
        <div class="story-body">
          ${item.quote ? `<blockquote>"${item.quote}"</blockquote>` : ""}
          ${item.paragraphs.map(p => `<p>${p}</p>`).join("")}
        </div>
      </div>

      <!-- Right Stub Column with Pure CSS Fake Barcode -->
      <div class="right">
        <div class="fake-barcode"></div>
      </div>
    `;

    // Click ticket to stack-rotate
    ticketElement.addEventListener("click", () => {
      nextTicket();
    });

    container.appendChild(ticketElement);
  });

  updateStackClasses();
}


function updateStackClasses() {
  const tickets = document.querySelectorAll("#ticket-stack-container .ticket");
  const total = tickets.length;

  tickets.forEach((ticket, idx) => {
    ticket.classList.remove("active", "next-1", "next-2", "hidden-stack");

    const offset = (idx - currentTicketIndex + total) % total;

    if (offset === 0) {
      ticket.classList.add("active");
    } else if (offset === 1) {
      ticket.classList.add("next-1");
    } else if (offset === 2) {
      ticket.classList.add("next-2");
    } else {
      ticket.classList.add("hidden-stack");
    }
  });

  const badge = document.getElementById("ticket-counter-badge");
  if (badge) {
    badge.textContent = `Story ${currentTicketIndex + 1} of ${total}`;
  }
}

function nextTicket() {
  currentTicketIndex = (currentTicketIndex + 1) % seamanStories.length;
  updateStackClasses();
}

document.addEventListener("DOMContentLoaded", renderTicketStack);


// CAROUSEL COURSE IMAGE MODAL// Carousel Auto-play Interval Setup
let coverflowTimer = null;
const AUTO_PLAY_SPEED = 3000; // Adjust speed (3 seconds)

function startCoverflowAutoplay() {
  if (coverflowTimer) clearInterval(coverflowTimer);
  coverflowTimer = setInterval(() => {
    // Triggers click on your next button ID
    const nextBtn = document.getElementById("nextBtn");
    if (nextBtn) nextBtn.click();
  }, AUTO_PLAY_SPEED);
}

function stopCoverflowAutoplay() {
  if (coverflowTimer) {
    clearInterval(coverflowTimer);
    coverflowTimer = null;
  }
}

// Initialize Lightbox Modal Handlers
document.addEventListener("DOMContentLoaded", () => {
  const modal = document.getElementById("course-modal");
  const modalImg = document.getElementById("course-modal-img");
  const closeBtn = document.getElementById("close-course-modal");
  const coverflowCards = document.querySelectorAll(".coverflow-card");

  // Open Modal on Card Click
  coverflowCards.forEach(card => {
    card.addEventListener("click", (e) => {
      // Allow modal open if active card or any clicked coverflow card
      const img = card.querySelector(".course-poster-img");
      if (img && modal && modalImg) {
        stopCoverflowAutoplay(); // PAUSE CAROUSEL
        modalImg.src = img.src;
        modalImg.alt = img.alt || "Course Poster Preview";
        modal.classList.add("active");
      }
    });
  });

  // Close Modal Handler
function closeModal() {
  const modal = document.getElementById("course-modal");
  if (modal && modal.classList.contains("active")) {
    modal.classList.remove("active"); // Triggers unpop scale back to 0.7
    
    // Resume auto-play after modal finish closing
    startCoverflowAutoplay();
  }
}

  if (closeBtn) closeBtn.addEventListener("click", closeModal);

  // Close when clicking overlay backdrop
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
  }

  // Close when pressing Escape key
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal && modal.classList.contains("active")) {
      closeModal();
    }
  });

  // Start Autoplay on load
  startCoverflowAutoplay();
});




// DATABASE OF COURSE REQUIREMENTS ====================================================================================================================//
const courseRequirementsData = {

  // STCW-MARINA COURSES ==============================================================================================================================//
  "AFF": {
    title: "Advanced Fire Fighting (AFF)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSfqeFgcvI2ffvrVhPYiF1Nnbtfbb6WxiqZMrTjdc1amfeby_A/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Background, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Basic Training Certificate (BT Certificate/COP)"
    ]
  },
  "WALKIN": {
    title: "Basic Training (BT) Non-Alumni",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSeqphSSPVGqdoRQ4r_TS9slgxORrHeB8AuiRJD-KeJF0MLNvQ/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Background, White Polo Shirt)",
      "Passport or PSA Birth Certificate",
      "Valid Medical Certificate in PEME Form"
    ]
  },
  "FRESH": {
    title: "Basic Training (BT) DMMA Alumni",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSfRrezw6YIL9GEIC_cP6QpOnWwVm99rNVeDBqxjazd9Q_1UYA/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Background, White Polo Shirt)",
      "Passport or PSA Birth Certificate",
      "Valid Medical Certificate in PEME Form"
    ]
  },
  "BTOC": {
    title: "Basic Training for Oil and Chemical Tanker Cargo Operation (BTOCTCO)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSeklf_qag20Nfo9mrRpY1fTRuc9arBl9pMJ6K4aJ5rA5499NA/viewform?usp=embedded_form_link",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Basic Training Certificate or BT COP"
    ]
  },
  "MEFA": {
    title: "Medical First Aid (MEFA)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSdjpMR5vSSVmjI_fxRBIbhwpJL4tEvno_pfE0t5Fd2XrYI5dA/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Basic Training Certificate (BT Certificate)"
    ]
  },
  "RCAFF": {
    title: "Refresher Course on Advanced Fire Fighting (RCAFF)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSfqB5hMDCJMxBkysfB2ccn97TuKh9GJ6LgwvvBlLFObkJlyIA/viewform?usp=embedded_form_link",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Valid AFF Certificate of Proficiency (COP)",
      "Seafarer's Record Book (SRB)",
      "First Page and Entries Showing at Least 12 Months onboard Experience within the last 5 years",
      "Company issued Sea Service Record Showing at Least 12 Months on board Experience within the last 5 years"
    ]
  },
  "RCBT": {
    title: "Refresher Course on Basic Training (RCBT)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSfwbu59Rg6G3O9QpkIp4PzuRz_CopzaUSt2TNg15rLyCPQVQA/viewform?usp=embedded_form_link",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (PEME Form - MARINA Accredited)",
      "Valid BT Certificate of Proficiency (COP)",
      "Seafarer's Record Book (SRB) First Page and Entries showing at least 12 months onboard experience within the last 5 years ",
      "Company issued Sea Service Record Showing at Least 12 Months on board Experience within the last 5 years"
    ]
  },
  "RCSCRB": {
    title: "Refresher Course on Survival Craft and Rescue Boat (RCSCRB)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSe3e3cmXOLt75KlJqfCN8JMtS2xCNtblZqtYLs7w-Twta8LXQ/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Valid SCRB Certificate of Proficiency (COP)",
      "Seafarer's Record Book (SRB)",
      "First Page and Entries Showing at Least 12 Months onboard Experience within the last 5 years",
      "Company issued Sea Service Record Showing at Least 12 Months on board Experience within the last 5 years"
    ]
  },
  "EWK": {
    title: "Ratings Forming Part of a Watch in a Manned Engine-room (RFPEW)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSc9MdxFgy1aEHoAl92Q2epFLViMHewRKocrHAEti6uiaK-8Yw/viewform?usp=embedded_form_link",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Basic Training Certificate (BT Certificate)"
    ]
  },
  "DWK": {
    title: "Ratings Forming Part of a Navigational Watch (RFPNW)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSd7FV7qxjiIUT2qpKcVig-Rch4Hway07ZFXSBJQLY2meYUkFg/viewform?usp=embedded_form_link",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Basic Training Certificate (BT Certificate)"
    ]
  },
  "SAT-SDSD": {
    title: "Security Awareness Training & Seafarers with Designated Security Duties (SAT-SDSD)",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLScjyfMi0dXcFKrOswTWx05RcS9DLVyQbgJYadytKAZ1SuqC3Q/viewform?usp=embedded_form_link",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Basic Training Certificate/ COP"
    ]
  },
  "UC BT-PSSR": {
    title: "Updating Course on BT-PSSR",
    badge: "STCW MANDATORY",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSfj8UhG6hzUOPWMV5pfAaoLAXmoIgrQrdpG_at4Vf4ZDnncPA/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "Medical Certificate (MARINA Accredited)",
      "Basic Training Certificate/ COP"
    ]
  },

  // INHOUSE COURSES =================================================================================================================================//
  "MARPOL": {
    title: "Consolidated Marine Pollution (MARPOL)",
    badge: "IN-HOUSE",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSf7q_vtqMIRhKrWBl01pH9ZcuPu1L2OhgzQhds9i5vs_YdpFQ/viewform?usp=embedded_form_link",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "BT Certificate"
    ]
  },
  "STAB&TRIM": {
    title: "Advanced Training for Stability and Trim (STAB & TRIM)",
    badge: "IN-HOUSE",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSe3JU9Ab8rfLcwB4AjU1Rg8xVqnSXHNGiiQHPls74p6eZUfQw/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Birth Certificate or Valid Passport",
      "BT Certificate"
    ]
  },
  "HAZMAT": {
    title: "HAZMAT",
    badge: "IN-HOUSE",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSfhFYH4csN9_q0KK7i0d1TWcQrvCXEpIqoYs147gjT0lNABAA/viewform",
    requirements: [
      "PSA Birth Certificate or Valid Passport",
      "Seafarer's Registration Number",
      "BT Certificate"
    ]
  },
  "PADAMS": {
    title: "PADAMS",
    badge: "IN-HOUSE",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSdkl4IC1fgRQMjp29K_4agq5-BwHtYMiSYFn4n9cuKGUKlLqA/viewform",
    requirements: [
      "PSA Birth Certificate or Valid Passport",
      "Seafarer's Registration Number",
      "BT Certificate"
    ]
  },

  // PROFESSIONAL DEV COURSE ============================================================================================================================//
  "IMO609": {
    title: "IMO Model Course 6.09",
    badge: "PROFESSIONAL DEVELOPMENT",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSd6OcK0b6WZmaAyDWdkOtMRt79qEyTNCRYORNiUlAagTLQkjQ/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Passport or PSA Birth Certificate"
    ]
  },
  "IMO312": {
    title: "IMO Model Course 3.12",
    badge: "PROFESSIONAL DEVELOPMENT",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSfLJD9634gNRkmZ6Lx10f13lQr_MTe3hyVecbw8gDxyELwoBA/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Passport or PSA Birth Certificate",
      "IMO Model Course 6.09 (Certificate of Completion)"
    ]
  },
  "IMO610": {
    title: "IMO Model Course 6.10",
    badge: "PROFESSIONAL DEVELOPMENT",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSeyR8tCYuLJjTyBB7cHmN2385CA1VDfk0FVTkiZo_sAd5BiOw/viewform",
    requirements: [
      "Screenshot of Seafarers Registration Number (SRN)",
      "ID Picture (2x2, White Back Ground, White Polo Shirt)",
      "Passport or PSA Birth Certificate",
      "IMO Model Course 6.09 (Certificate of Completion)",
      "IMO Model Course 3.12 (Certificate of Completion)"
    ]
  },

  // PASSENGER COURSE =================================================================================================================================//
  "STPPDSPPST": {
    title: "Safety Training for Personnel Providing Direct Service to Passengers in Passenger Spaces Training (STPPDSPPST)",
    badge: "PASSENGER SHIP COURSE",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSe3CstSMQKiej8-rP2_3S1b-2pFbkHUs4YemoqOUqrFaP3e3g/viewform",
    requirements: [
      "PSA Birth Certificate / Passport ",
      "Seafarer’s Registration Number",
      "Valid Medical in PEME Form",
      "BT Certificate"
    ]
  },
  "PSCMT": {
    title: "Passenger Ship Crowd Management Training (PSCMT)",
    badge: "PASSENGER SHIP COURSE",
    link: "https://docs.google.com/forms/d/e/1FAIpQLSfQeGb8QubNJ4SFdnFPTTtOLc5raHhrtMjS04xKSq4wkNnhmw/viewform",
    requirements: [
      "PSA Birth Certificate / Passport",
      "Seafarer’s Registration Number",
      "Valid Medical in PEME Form",
      "Safety Training for Personnel Providing Direct Service to Passenger (STPPDSP) Certificate"
    ]
  },
  "PSCMHBT": {
    title: "Passenger Ship Crisis Management and Human Behavior Training (PSCMHBT)",
    badge: "PASSENGER SHIP COURSE",
    link: "https://docs.google.com/forms/d/e/1FAIpQLScAsAx3XHtAuMars60pHwxHtXKKmMRZ2WTr9o9b0EHjQwBV1g/viewform",
    requirements: [
      "PSA Birth Certificate / Passport",
      "Seafarer’s Registration Number",
      "Valid Medical in PEME Form",
      "Safety Training for Personnel Providing Direct Service to Passenger (STPPDSP) Certificate",
      "Passenger Ship Crowd Management (PSCM) Certificate"
    ]
  },
  // PACKAGES
  "PACKAGE A": {
    title: "Package A",
    badge: "COURSE PACKAGE",
    link: "https://docs.google.com/forms/d/e/1FAIpQLScxPRObt9-6EQ7Dp72HI1Wm9Px5goHH_5Ty7dNtAiAd7F5u3w/viewform",
    requirements: [
      "PSA Birth Certificate / Passport",
      "Seafarer’s Registration Number",
      "Valid Medical in PEME Form"
    ]
  }

};


// FUNCTION TO OPEN DRAWER WITH DYNAMIC DATA & SUPABASE PRICES

async function openRequirementsDrawer(courseIdentifier) {
  const priceElem = document.getElementById('drawerCoursePrice');
  const alumniElem = document.getElementById('drawerAlumniPrice');
  const enrollBtn = document.getElementById('drawerEnrollBtn');

  // Price Currency Formatter Helper
  const formatPrice = (val, fallbackVal = 'N/A') => {
    if (val === null || val === undefined || val === '' || val === 'NULL') return fallbackVal;
    if (String(val).includes('₱')) return val;
    const num = parseFloat(String(val).replace(/[^0-9.]/g, ''));
    if (isNaN(num) || num === 0) return fallbackVal;
    return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(num);
  };

  // Helper function to safely render checklist items matching your HTML element ID (reqListContainer)
  const renderRequirementsList = (reqs) => {
    const listContainer = document.getElementById('reqListContainer') || document.getElementById('reqlistContainer');
    if (listContainer && Array.isArray(reqs)) {
      listContainer.innerHTML = '';
      reqs.forEach(reqText => {
        const li = document.createElement('li');
        li.innerHTML = `<span class="check-icon">✓</span><div><strong>${reqText}</strong></div>`;
        listContainer.appendChild(li);
      });
    }
  };

  // -------------------------------------------------------------
  // DIRECT OVERRIDE ONLY FOR REFRESHER COURSES (RCAFF, RCBT, RCSCRB)
  // -------------------------------------------------------------
  const rawKey = String(courseIdentifier).toUpperCase().trim();
  if (['RCAFF', 'RCBT', 'RCSCRB'].includes(rawKey)) {
    if (priceElem) priceElem.innerText = "Loading...";
    if (alumniElem) alumniElem.innerText = "N/A";

    const localData = typeof courseRequirementsData !== 'undefined' ? courseRequirementsData[rawKey] : null;
    if (localData) {
      if (document.getElementById('drawerCourseTitle')) {
        document.getElementById('drawerCourseTitle').innerText = localData.title;
      }
      if (document.getElementById('drawerBadge')) {
        document.getElementById('drawerBadge').innerText = localData.badge || "STCW MANDATORY";
      }
      if (enrollBtn && localData.link) {
        enrollBtn.href = localData.link;
        enrollBtn.target = "_blank";
      }
      renderRequirementsList(localData.requirements);
    }

    const drawer = document.getElementById('requirementsDrawer');
    const overlay = document.getElementById('requirementsOverlay');
    if (drawer) drawer.classList.add('open');
    if (overlay) overlay.classList.add('active');
    document.body.style.overflow = 'hidden';

    if (typeof db !== 'undefined' && db) {
      const targetId = rawKey === 'RCAFF' ? '14' : rawKey === 'RCBT' ? '15' : '16';
      try {
        const { data, error } = await db.from('Course').select('*').eq('id', targetId).single();
        if (data && !error && priceElem) {
          const dbFee = data.fee ?? data.price ?? data.regular_price ?? 0;
          priceElem.innerText = formatPrice(dbFee);
        } else if (priceElem) {
          priceElem.innerText = "N/A";
        }
      } catch (e) {
        if (priceElem) priceElem.innerText = "N/A";
      }
    }
    return;
  }

  // -------------------------------------------------------------
  // STANDARD FUNCTIONALITY FOR ALL OTHER COURSES
  // -------------------------------------------------------------
  const refresherMap = {
    'rcaff': 'Refresher Course on Advanced Fire Fighting (RCAFF)',
    'rcbt': 'Refresher Course on Basic Training (RCBT)',
    'rcscrb': 'Refresher Course on Survival Craft and Rescue Boat (RCSCRB)'
  };

  const keyLower = String(courseIdentifier).toLowerCase().trim();
  if (refresherMap[keyLower]) {
    courseIdentifier = refresherMap[keyLower];
  }

  if (priceElem) priceElem.innerText = "Loading...";
  if (alumniElem) alumniElem.innerText = "Loading...";

  let localData = courseRequirementsData[courseIdentifier];
  if (!localData && typeof courseIdentifier === 'string') {
    const matchedKey = Object.keys(courseRequirementsData).find(
      k => courseRequirementsData[k].title.toLowerCase() === courseIdentifier.toLowerCase()
    );
    if (matchedKey) localData = courseRequirementsData[matchedKey];
  }

  const initialTitle = localData ? localData.title : String(courseIdentifier);
  const isFreshGrad = String(courseIdentifier).toUpperCase().includes('FRESH') || initialTitle.toLowerCase().includes('fresh');

  const titleElem = document.getElementById('drawerCourseTitle');
  const badgeElem = document.getElementById('drawerBadge');

  if (titleElem) titleElem.innerText = initialTitle;
  if (badgeElem) badgeElem.innerText = localData ? localData.badge : "STCW MANDATORY";

  if (enrollBtn && localData && localData.link) {
    enrollBtn.href = localData.link;
    enrollBtn.target = "_blank";
  }

  const defaultReqs = localData ? localData.requirements : [
    "Screenshot of Seafarers Registration Number (SRN)",
    "ID Picture (2x2, White Background, White Polo Shirt)",
    "Birth Certificate or Valid Passport",
    "Medical Certificate (MARINA Accredited)"
  ];
  renderRequirementsList(defaultReqs);

  const drawer = document.getElementById('requirementsDrawer');
  const overlay = document.getElementById('requirementsOverlay');
  if (drawer) drawer.classList.add('open');
  if (overlay) overlay.classList.add('active');
  document.body.style.overflow = 'hidden';

  if (typeof db !== 'undefined' && db) {
    try {
      const { data: rows, error } = await db.from('Course').select('*');

      if (error) {
        console.error("Supabase API Error:", error);
        if (priceElem) priceElem.innerText = "N/A";
        if (alumniElem) alumniElem.innerText = "N/A";
        return;
      }

      if (rows && rows.length > 0) {
        const targetSearchKey = String(courseIdentifier).toLowerCase().trim();
        let targetTitleKey = String(initialTitle).toLowerCase().trim();

        const acronymMatch = targetTitleKey.match(/\(([^)]+)\)/);
        const acronym = acronymMatch ? acronymMatch[1].toLowerCase().trim() : targetSearchKey;

        const isBTStandardCard = (
          targetTitleKey.startsWith("basic training (bt)") ||
          targetSearchKey === "walkin" ||
          targetSearchKey === "fresh" ||
          targetTitleKey.includes("dmma fresh grad") ||
          targetTitleKey.includes("bt walk-in")
        ) && !targetTitleKey.includes("refresher");

        const dbCourse = rows.find(row => {
          const rawTitle = (row.title || row.course_title || row.name || '').toLowerCase().trim();
          if (!rawTitle) return false;

          if (rawTitle === targetTitleKey || rawTitle === targetSearchKey) return true;

          if (isBTStandardCard) {
            return rawTitle === "basic training" || rawTitle === "basic training (bt)" || rawTitle === "bt";
          }

          if (acronym && (rawTitle.includes(`(${acronym})`) || rawTitle.endsWith(` ${acronym}`))) return true;

          return rawTitle.includes(targetTitleKey) || targetTitleKey.includes(rawTitle);
        });

        if (dbCourse) {
          const dbFee = dbCourse.fee ?? dbCourse.price ?? dbCourse.regular_price ?? dbCourse.walkin_fee ?? dbCourse.walk_in_fee ?? 0;
          let dbGradFee = dbCourse.gradFee ?? dbCourse.alumni_price ?? dbCourse.grad_fee ?? dbCourse.alumni_fee ?? dbCourse.fresh_grad_fee ?? dbCourse.alumni_rate ?? null;

          if (dbGradFee === 'EMPTY' || dbGradFee === 'NULL' || String(dbGradFee).trim() === '') {
            dbGradFee = null;
          }

          const formattedRegular = formatPrice(dbFee);
          const formattedAlumni = dbGradFee !== null ? formatPrice(dbGradFee) : "N/A";

          if (isFreshGrad) {
            if (priceElem) priceElem.innerText = formattedAlumni;
            if (alumniElem) alumniElem.innerText = formattedAlumni;
          } else {
            if (priceElem) priceElem.innerText = formattedRegular;
            if (alumniElem) alumniElem.innerText = formattedAlumni;
          }

          const dbUrl = isFreshGrad
            ? (dbCourse.gradFormUrl || dbCourse.fresh_grad_form || dbCourse.grad_link || null)
            : (dbCourse.googleFormUrl || dbCourse.form_url || dbCourse.link || dbCourse.registration_link);

          if (enrollBtn) {
            if (dbUrl && String(dbUrl).trim() !== '') {
              let formUrl = String(dbUrl).trim();
              if (!formUrl.startsWith('http://') && !formUrl.startsWith('https://')) {
                formUrl = 'https://' + formUrl;
              }
              enrollBtn.href = formUrl;
            } else if (localData && localData.link) {
              enrollBtn.href = localData.link;
            }
          }
        } else {
          if (priceElem) priceElem.innerText = "N/A";
          if (alumniElem) alumniElem.innerText = "N/A";
        }
      }
    } catch (err) {
      console.error("Execution Exception:", err);
      if (priceElem) priceElem.innerText = "N/A";
      if (alumniElem) alumniElem.innerText = "N/A";
    }
  }
}

// FUNCTION TO CLOSE DRAWER
function closeRequirementsDrawer() {
  const drawer = document.getElementById('requirementsDrawer');
  const overlay = document.getElementById('requirementsOverlay');

  if (drawer) drawer.classList.remove('open');
  if (overlay) overlay.classList.remove('active');
  document.body.style.overflow = ''; // Unlocks background scroll
}


// AI CHATBOT SCRIPT ////
// Toggle Floating Chat Head
function toggleAIChatBubble() {
  const widget = document.getElementById('aiBubbleWidget');
  const chatWindow = document.getElementById('aiChatWindow');
  
  if (chatWindow.classList.contains('open')) {
    chatWindow.classList.remove('open');
    widget.classList.remove('active');
  } else {
    chatWindow.classList.add('open');
    widget.classList.add('active');
  }
}

function handleBubbleKeyPress(e) {
  if (e.key === 'Enter') sendBubbleChatMessage();
}

async function sendBubbleChatMessage() {
  const inputElem = document.getElementById('aiUserInput');
  const container = document.getElementById('aiChatMessages');
  const rawQuery = inputElem.value.trim();

  if (!rawQuery) return;

  const query = rawQuery.toLowerCase();

  // 1. Append User Message
  const userDiv = document.createElement('div');
  userDiv.className = 'ai-msg user';
  userDiv.innerText = rawQuery;
  container.appendChild(userDiv);
  inputElem.value = '';
  container.scrollTop = container.scrollHeight;

  // 2. Append Animated Bot Typing Indicator
  const botDiv = document.createElement('div');
  botDiv.className = 'ai-msg bot';
  botDiv.innerHTML = `
    <div class="typing-dots">
      <span></span><span></span><span></span>
    </div>`;
  container.appendChild(botDiv);
  container.scrollTop = container.scrollHeight;

  try {
    // Query Supabase live dataset
    const { data: courses, error } = await db
      .from('Course')
      .select('title, fee, gradFee, duration, schedules, googleFormUrl');

    if (error || !courses || courses.length === 0) {
      botDiv.innerText = "I couldn't reach the course database right now. Please check our course cards directly!";
      return;
    }

    const sanitizedCourses = courses.map(c => {
      let scheduleList = [];
      if (c.schedules) {
        try {
          const parsed = typeof c.schedules === 'string' ? JSON.parse(c.schedules) : c.schedules;
          if (Array.isArray(parsed)) scheduleList = parsed;
        } catch (_) {
          if (typeof c.schedules === 'string' && c.schedules.trim() !== '[]' && c.schedules.trim() !== '') {
            scheduleList = [c.schedules];
          }
        }
      }
      return {
        title: c.title || 'Course',
        fee: c.fee || 'N/A',
        gradFee: c.gradFee || 'N/A',
        duration: c.duration || 'N/A',
        schedules: scheduleList,
        link: c.googleFormUrl || '#'
      };
    });

    // Helper: Typo-Tolerant Keyword Matcher
    const hasKeyword = (terms) => terms.some(term => query.includes(term));

    const isScheduleQuery = hasKeyword(['sched', 'sked', 'early', 'earl', 'date', 'when', 'time']);
    const isPriceQuery = hasKeyword(['price', 'fee', 'rate', 'cost', 'how much', 'pay', 'tuition']);
    const isEnrollQuery = hasKeyword(['enroll', 'enrol', 'register', 'apply', 'step', 'how to']);

    // -------------------------------------------------------------
    // INTENT 1: GLOBAL ACTION INTENTS (Enrollment / All Schedules)
    // -------------------------------------------------------------
    
    // Enrollment Steps
    if (isEnrollQuery && !hasKeyword(['bt', 'aff', 'pssr', 'mefa', 'sat'])) {
      botDiv.innerHTML = `📝 <strong>Step-by-Step Online Enrollment Guide:</strong><br><br>` +
        `<strong>Step 1:</strong> Select your desired course card on the homepage.<br>` +
        `<strong>Step 2:</strong> Click <strong>Requirements</strong> to view mandatory documents.<br>` +
        `<strong>Step 3:</strong> Click <strong>Proceed to Online Enrollment</strong> inside the drawer.<br>` +
        `<strong>Step 4:</strong> Fill out the Google Form and upload your requirements.`;
      container.scrollTop = container.scrollHeight;
      return;
    }

    // Earliest / General Schedules (Catches "earliest", "earlist", "erliest", "schedules")
    if (isScheduleQuery && !hasKeyword(['bt', 'aff', 'pssr', 'mefa', 'sat-sdsd'])) {
      const activeSchedules = sanitizedCourses
        .filter(c => c.schedules.length > 0)
        .map(c => `• <strong>${c.title}</strong>: ${c.schedules.join(', ')}`);

      if (activeSchedules.length > 0) {
        botDiv.innerHTML = `📅 <strong>All Upcoming Course Schedules:</strong><br><br>` + activeSchedules.join('<br>');
      } else {
        botDiv.innerText = "No upcoming course schedules are currently posted in the system.";
      }
      container.scrollTop = container.scrollHeight;
      return;
    }

    // -------------------------------------------------------------
    // INTENT 2: SPECIFIC COURSE SEARCH
    // -------------------------------------------------------------
    const isWalkIn = hasKeyword(['walk', 'regular', 'standard']);
    const isGrad = hasKeyword(['grad', 'alumni', 'fresh']);

    const stopWords = ['how', 'to', 'can', 'i', 'the', 'for', 'of', 'in', 'on', 'a', 'an', 'what', 'is', 'are', 'schedule', 'schedules', 'sched', 'sked', 'price', 'prices', 'rate', 'rates', 'cost', 'fee', 'fees', 'walk-in', 'walkin', 'fresh', 'grad', 'alumni', 'earliest', 'earlist'];
    const queryTokens = query.replace(/[^\w\s-]/gi, '').split(/\s+/).filter(t => !stopWords.includes(t) && t.length > 1);

    let bestMatch = null;
    let highestScore = 0;

    sanitizedCourses.forEach(c => {
      const titleLower = c.title.toLowerCase();
      const codeMatch = titleLower.match(/\(([^)]+)\)/);
      const acronym = codeMatch ? codeMatch[1].toLowerCase().trim() : '';
      let score = 0;

      if (acronym && queryTokens.includes(acronym)) score += 60;

      if (query.includes('pssr') && titleLower.includes('pssr')) score += 80;
      if (query.includes('pssr') && !titleLower.includes('pssr')) score -= 50;

      if ((query.includes('refresher') || query.includes('rcbt') || query.includes('rcaff')) && titleLower.includes('refresher')) {
        score += 80;
      }
      if (!query.includes('refresher') && titleLower.includes('refresher') && !query.includes('rcbt') && !query.includes('rcaff')) {
        score -= 40;
      }

      queryTokens.forEach(token => {
        if (titleLower.includes(token)) score += 25;
      });

      if (score > highestScore) {
        highestScore = score;
        bestMatch = c;
      }
    });

    if (bestMatch && highestScore >= 20) {
      const schedText = bestMatch.schedules.length > 0 
        ? bestMatch.schedules.map(s => `<strong>${s}</strong>`).join(', ') 
        : '<em>No active upcoming schedule listed (Please inquire with Admin)</em>';

      let rateText = `• <strong>Non-Alumni / Regular Rate:</strong> ${bestMatch.fee}<br>• <strong>Fresh Grad / Alumni Rate:</strong> ${bestMatch.gradFee}`;
      
      if (isWalkIn) rateText = `• <strong>Non-Alumni / Regular Rate:</strong> <strong>${bestMatch.fee}</strong>`;
      else if (isGrad) rateText = `• <strong>Fresh Grad / Alumni Rate:</strong> <strong>${bestMatch.gradFee}</strong>`;

      if (isScheduleQuery) {
        botDiv.innerHTML = `📅 <strong>${bestMatch.title} Schedule:</strong><br><br>` +
          `• <strong>Upcoming Dates:</strong> ${schedText}<br>` +
          `• <strong>Duration:</strong> ${bestMatch.duration}<br><br>` +
          `${rateText}`;
      } else if (isPriceQuery) {
        botDiv.innerHTML = `💳 <strong>${bestMatch.title} Pricing:</strong><br><br>` +
          `${rateText}<br>` +
          `• <strong>Duration:</strong> ${bestMatch.duration}`;
      } else {
        botDiv.innerHTML = `⚓ <strong>${bestMatch.title}</strong><br><br>` +
          `${rateText}<br>` +
          `• <strong>Duration:</strong> ${bestMatch.duration}<br>` +
          `• <strong>Upcoming Dates:</strong> ${schedText}`;
      }

      container.scrollTop = container.scrollHeight;
      return;
    }

    // Fallback
    botDiv.innerHTML = `Hello! 👋 How can I assist you? Try asking:<br><br>` +
      `• <em>"How to enroll"</em><br>` +
      `• <em>"BT Non-Alumni schedule"</em><br>` +
      `• <em>"AFF price"</em><br>` +
      `• <em>"PSSR schedule"</em>`;

  } catch (err) {
    botDiv.innerText = "Connection issue. Please try again!";
  }

  container.scrollTop = container.scrollHeight;
}


/* ============================================================
   GLASS SEARCH OVERLAY & DIRECT COURSE SCROLL HIGHLIGHT
   ============================================================ */

function openSearchModal() {
  const modal = document.getElementById('courseSearchModal');
  if (modal) {
    modal.classList.add('active');
    setTimeout(() => {
      const input = document.getElementById('courseSearchInput');
      if (input) input.focus();
    }, 100);
  }
}

function closeSearchModal() {
  const modal = document.getElementById('courseSearchModal');
  if (modal) modal.classList.remove('active');
}

function handleModalBackdropClick(e) {
  if (e.target.id === 'courseSearchModal') {
    closeSearchModal();
  }
}

function clearCourseSearch() {
  const input = document.getElementById('courseSearchInput');
  const resultsContainer = document.getElementById('searchDropdownMenu');
  const clearBtn = document.getElementById('modalClearBtn');
  
  if (input) input.value = '';
  if (resultsContainer) resultsContainer.innerHTML = '';
  if (clearBtn) clearBtn.style.display = 'none';
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSearchModal();
});


function handleSearchInput() {
  const input = document.getElementById('courseSearchInput');
  const query = input ? input.value.trim().toLowerCase() : '';
  const resultsContainer = document.getElementById('searchDropdownMenu');
  const clearBtn = document.getElementById('modalClearBtn');

  if (!resultsContainer) return;

  if (clearBtn) {
    clearBtn.style.display = query.length > 0 ? 'block' : 'none';
  }

  if (query.length === 0) {
    resultsContainer.innerHTML = '';
    return;
  }

  // Exact 4 sub-tab section IDs
  const targetSubTabs = [
    { id: 'stcw-tab', label: 'STCW' },
    { id: 'in-house-tab', label: 'IN-HOUSE' },
    { id: 'prof-tab', label: 'PROFESSIONAL' },
    { id: 'passenger-courses-landing', label: 'PASSENGER' }
  ];

  const matchedCourses = [];
  const seenTitles = new Set();

  targetSubTabs.forEach(({ id: tabId, label: tabLabel }) => {
    const tabSection = document.getElementById(tabId);
    if (!tabSection) return;

    // Target every .course-card directly inside the sub-tab section
    const cards = tabSection.querySelectorAll('.course-card');

    cards.forEach((card) => {
      // Find course title heading inside the card
      const titleElem = card.querySelector('h1, h2, h3, h4, h5, h6, .course-title, .card-title, strong');
      if (!titleElem) return;

      const fullTitle = titleElem.textContent.trim();
      const cleanKey = fullTitle.toLowerCase().replace(/\s+/g, ' ');

      // Ignore general section headings
      if (
        cleanKey.includes('trainings offered') || 
        cleanKey.includes('maritime training') ||
        cleanKey.includes('in-house maritime training courses')
      ) {
        return;
      }

      if (cleanKey.includes(query) && !seenTitles.has(cleanKey)) {
        seenTitles.add(cleanKey);

        // Assign ID directly to <div class="course-card">
        if (!card.id) {
          card.id = 'course-card-' + cleanKey.replace(/[^a-z0-9]/g, '-');
        }

        matchedCourses.push({
          cardId: card.id,
          title: fullTitle,
          tabId: tabId,
          tabLabel: tabLabel
        });
      }
    });
  });

  // Render Results List with Tab Tag
  if (matchedCourses.length === 0) {
    resultsContainer.innerHTML = `
      <div class="search-no-results">
        <i class="fa-solid fa-circle-exclamation"></i>
        <p>No training courses found matching "${query}"</p>
      </div>
    `;
  } else {
    resultsContainer.innerHTML = matchedCourses.map(course => `
      <div class="search-result-item" onclick="selectAndHighlightCourse('${course.cardId}', '${course.tabId}')">
        <span class="result-title">${course.title}</span>
        <span class="result-category-tag">${course.tabLabel}</span>
      </div>
    `).join('');
  }
}

function selectAndHighlightCourse(cardId, tabId) {
  closeSearchModal();
  clearCourseSearch();

  // 1. Unhide target sub-tab section
  const allTabs = ['stcw-tab', 'in-house-tab', 'prof-tab', 'passenger-courses-landing'];
  
  allTabs.forEach(id => {
    const section = document.getElementById(id);
    if (section) {
      if (id === tabId) {
        section.classList.remove('hidden');
        section.style.display = 'block';
      } else {
        section.classList.add('hidden');
        section.style.display = 'none';
      }
    }
  });

  if (typeof switchTab === 'function' && tabId) {
    try { switchTab(tabId); } catch (e) {}
  }

  window.location.hash = tabId;

  // 2. Clear old highlights
  document.querySelectorAll('.card-highlight-active').forEach(c => {
    c.classList.remove('card-highlight-active');
  });

  // 3. Scroll & apply highlight to the full <div class="course-card">
  setTimeout(() => {
    const targetCard = document.getElementById(cardId);

    if (targetCard) {
      // Unhide parent containers up DOM tree if hidden
      let ancestor = targetCard;
      while (ancestor && ancestor !== document.body) {
        ancestor.classList.remove('hidden');
        if (window.getComputedStyle(ancestor).display === 'none') {
          ancestor.style.display = 'block';
        }
        ancestor = ancestor.parentElement;
      }

      // Smooth scroll target card into center view
      targetCard.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });

      // Add glow ring around the ENTIRE outer <div class="course-card">
      targetCard.classList.add('card-highlight-active');

      // Auto-remove highlight after 3.5 seconds
      setTimeout(() => {
        targetCard.classList.remove('card-highlight-active');
      }, 1000);
    }
  }, 250);
}



/* ============================================================
   AUTOMATIC & PERSISTENT ANNOUNCEMENT SYSTEM
   ============================================================ */

async function loadAnnouncementsFromDatabase() {
  const publicDisplay = document.getElementById('announcementDisplay');
  const adminContainer = document.getElementById('adminAnnouncementList');

  // 1. Offline handling
  if (!navigator.onLine) {
    const offlineData = localStorage.getItem('cached_announcements');
    if (offlineData) {
      const cachedAnnouncements = JSON.parse(offlineData);
      currentAnnouncementsList = cachedAnnouncements;
      if (publicDisplay) renderPublicAnnouncements(cachedAnnouncements);
      return true;
    }
  }

  // Ensure db exists before querying
  if (typeof db === 'undefined' || !db) return false;

  try {
    const { data: announcements, error } = await db
      .from('Announcement')
      .select('*')
      .order('is_pinned', { ascending: false })
      .order('id', { ascending: false });

    if (error) {
      console.error('Error fetching announcements:', error);
      if (publicDisplay) {
        publicDisplay.innerHTML = `
          <div class="no-announcements-placeholder">
            <i class="fa-solid fa-bell-slash"></i> NO ANNOUNCEMENTS!
          </div>`;
      }
      return true;
    }

    // Persist dynamic data locally for offline viewing
    localStorage.setItem('cached_announcements', JSON.stringify(announcements || []));
    currentAnnouncementsList = announcements || [];

    // 1. Render Public Homepage Banner
    if (publicDisplay) {
      if (!announcements || announcements.length === 0) {
        publicDisplay.innerHTML = `
          <div class="no-announcements-placeholder">
            <i class="fa-solid fa-bell-slash"></i> NO ANNOUNCEMENTS!
          </div>`;
      } else {
        const pinnedItems = announcements.filter(ann => ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1);
        const regularItems = announcements.filter(ann => !(ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1));

        const renderCardHTML = (ann, index) => {
          const isPinned = ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1;
          const pinBadge = isPinned 
            ? `<span class="ann-pinned-minimal" title="Pinned Announcement" style="color: #ff6b00; font-size: 0.78rem; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; background: rgba(255, 107, 0, 0.1); padding: 2px 8px; border-radius: 6px;">⟟ Pinned</span>` 
            : '';
          const pinnedClass = isPinned ? 'is-pinned-card' : '';

          return `
            <div class="announcement-card-public type-${ann.type || 'info'} ${pinnedClass}" onclick="openAnnouncementModal(${index})" style="cursor: pointer;">
              <div class="ann-badge-row">
                <span class="ann-badge ann-badge-${ann.type || 'info'}">${(ann.type || 'INFO').toUpperCase()}</span>
                <div style="display: flex; align-items: center; gap: 10px;">
                  ${pinBadge}
                  <span class="ann-date"><i class="fa-regular fa-clock"></i> ${new Date(ann.created_at || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                </div>
              </div>
              <h4 class="ann-title">${ann.title}</h4>
              <p class="ann-body">${ann.content}</p>
            </div>
          `;
        };

        let htmlOutput = pinnedItems.map((ann, idx) => renderCardHTML(ann, idx)).join('');

        if (pinnedItems.length > 0 && regularItems.length > 0) {
          htmlOutput += `
            <div class="announcement-divider">
              <span><i class="fa-regular fa-clock" style="font-size: 0.7rem; margin-right: 5px;"></i> Recent Updates</span>
            </div>
          `;
        }

        htmlOutput += regularItems.map((ann, idx) => renderCardHTML(ann, pinnedItems.length + idx)).join('');
        publicDisplay.innerHTML = htmlOutput;
      }
    }

    // 2. Render Admin Dashboard Active List
    if (adminContainer) {
      if (!announcements || announcements.length === 0) {
        adminContainer.innerHTML = `<p style="color: #64748b; font-size: 0.9rem; margin-top: 10px; font-weight: 600;">NO ANNOUNCEMENTS POSTED YET</p>`;
      } else {
        adminContainer.innerHTML = announcements.map(ann => {
          const isPinned = ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1;
          const pinTag = isPinned 
            ? `<span style="color: #ff6b00; font-size: 0.72rem; font-weight: 700; background: rgba(255, 107, 0, 0.1); padding: 2px 7px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;">⟟ PINNED</span>` 
            : '';

          return `
            <div class="admin-ann-row">
              <div class="admin-ann-info">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <strong>${ann.title}</strong>
                  ${pinTag}
                  <span class="ann-type-tag type-${ann.type || 'info'}">${(ann.type || 'INFO').toUpperCase()}</span>
                </div>
                <div class="admin-ann-date" style="margin-top: 4px;">${new Date(ann.created_at || Date.now()).toLocaleString()}</div>
              </div>
              <div style="display: flex; gap: 8px; align-items: center;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="startEditAnnouncement(${ann.id})">
                  <i class="fa-solid fa-pen-to-square"></i> Edit
                </button>
                <button type="button" class="btn btn-danger btn-sm" onclick="deleteAnnouncement(${ann.id})">
                  <i class="fa-solid fa-trash"></i> Delete
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    return true;
  } catch (err) {
    console.error('Exception in loadAnnouncementsFromDatabase:', err);
    
    // Fallback to offline cache if query throws an exception
    const offlineData = localStorage.getItem('cached_announcements');
    if (offlineData && publicDisplay) {
      renderPublicAnnouncements(JSON.parse(offlineData));
    }
    
    return false;
  }
}

// Poller loop to ensure database read executes as soon as Supabase connects
let annPoller = setInterval(async () => {
  const loaded = await loadAnnouncementsFromDatabase();
  if (loaded) clearInterval(annPoller);
}, 250);

// Hook into page load and tab changes
document.addEventListener('DOMContentLoaded', loadAnnouncementsFromDatabase);
window.addEventListener('load', loadAnnouncementsFromDatabase);
window.addEventListener('hashchange', () => setTimeout(loadAnnouncementsFromDatabase, 150));

// Also call inside your existing loadCoursesFromDatabase function
async function loadCoursesFromDatabase() {
  try {
    const { data, error } = await db
      .from('Course')
      .select('*')
      .order('order_index', { ascending: true });

    if (error) {
      console.error('Supabase fetch error:', error);
      return;
    }

    courses = data || [];
    if (typeof renderCourses === 'function') renderCourses();
    if (typeof renderScheduleTab === 'function') renderScheduleTab();

    // Trigger announcements immediately alongside courses
    await loadAnnouncementsFromDatabase();
  } catch (err) {
    console.error('Database connection failed:', err);
  }
}

// Post Announcement
async function handlePostAnnouncement(event) {
  event.preventDefault();

  // 1. Capture all form values at the very start
  const titleInput = document.getElementById('announcementTitle');
  const typeInput = document.getElementById('announcementType');
  const contentInput = document.getElementById('announcementContent');
  const pinCheckbox = document.getElementById('announcementIsPinned');
  const editInput = document.getElementById('editingAnnouncementId');

  const title = titleInput ? titleInput.value.trim() : '';
  const type = typeInput ? typeInput.value : 'info';
  const content = contentInput ? contentInput.value.trim() : '';
  const isPinned = pinCheckbox ? Boolean(pinCheckbox.checked) : false;
  const editId = editInput ? editInput.value : '';

  if (!title || !content) {
    if (typeof showCustomAlert === 'function') {
      await showCustomAlert("Please fill in both title and content.", "warning");
    } else {
      alert("Please fill in both title and content.");
    }
    return;
  }

  try {
    if (editId) {
      // --- UPDATE EXISTING RECORD IN SUPABASE ---
      const { error } = await db
        .from('Announcement')
        .update({ 
          title: title, 
          type: type, 
          content: content, 
          is_pinned: isPinned 
        })
        .eq('id', editId);

      if (error) {
        if (typeof showCustomAlert === 'function') {
          await showCustomAlert("Failed to update announcement: " + error.message, "danger");
        } else {
          alert("Failed to update announcement: " + error.message);
        }
      } else {
        if (editInput) editInput.value = '';
        const submitBtn = document.querySelector('#announcementForm button[type="submit"]');
        if (submitBtn) submitBtn.textContent = "Publish Announcement";

        document.getElementById('announcementForm').reset();
        await loadAnnouncementsFromDatabase();

        if (typeof showCustomAlert === 'function') {
          await showCustomAlert("Announcement updated successfully!", "success");
        } else {
          alert("Announcement updated successfully!");
        }
      }
    } else {
      // --- CREATE NEW RECORD IN SUPABASE ---
      const { error } = await db
        .from('Announcement')
        .insert([{ 
          title: title, 
          type: type, 
          content: content, 
          is_active: true, 
          is_pinned: isPinned 
        }]);

      if (error) {
        if (typeof showCustomAlert === 'function') {
          await showCustomAlert("Failed to post announcement: " + error.message, "danger");
        } else {
          alert("Failed to post announcement: " + error.message);
        }
      } else {
        document.getElementById('announcementForm').reset();
        await loadAnnouncementsFromDatabase();

        if (typeof showCustomAlert === 'function') {
          await showCustomAlert("Announcement published successfully!", "success");
        } else {
          alert("Announcement published successfully!");
        }
      }
    }
  } catch (err) {
    console.error("Error submitting announcement:", err);
  }
}

// Delete Announcement
async function deleteAnnouncement(id) {
  if (!confirm("Are you sure you want to delete this announcement?")) return;

  try {
    const { error } = await db
      .from('Announcement')
      .delete()
      .eq('id', id);

    if (error) {
      alert("Delete failed: " + error.message);
    } else {
      await loadAnnouncementsFromDatabase();
    }
  } catch (err) {
    console.error("Error deleting announcement:", err);
  }
}


// Render function for Public Homepage Display + Modal Handler
function renderPublicAnnouncements(announcements) {
  const publicDisplay = document.getElementById('announcementDisplay');
  if (!publicDisplay) return;

  if (!announcements || announcements.length === 0) {
    publicDisplay.innerHTML = `
      <div class="no-announcements-placeholder">
        <i class="fa-solid fa-bell-slash"></i> NO ANNOUNCEMENTS!
      </div>`;
    return;
  }

  // 1. Separate into Pinned and Regular items
  const pinnedItems = announcements.filter(ann => ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1);
  const regularItems = announcements.filter(ann => !(ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1));

  // Combine into single array with Pinned items strictly at top
  const sortedAnnouncements = [...pinnedItems, ...regularItems];

  // Helper to render individual card HTML
  const renderCardHTML = (ann, index) => {
    const isPinned = ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1;
    const pinBadge = isPinned 
      ? `<span class="ann-pinned-minimal" title="Pinned Announcement" style="color: #ff6b00; font-size: 0.78rem; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; background: rgba(255, 107, 0, 0.1); padding: 2px 8px; border-radius: 6px;"><i class="fa-solid fa-thumbtack"></i> Pinned</span>` 
      : '';
    const pinnedClass = isPinned ? 'is-pinned-card' : '';

    return `
      <div class="announcement-card-public type-${ann.type || 'info'} ${pinnedClass}" onclick="openAnnouncementModal(${index})" style="cursor: pointer;">
        <div class="ann-badge-row">
          <span class="ann-badge ann-badge-${ann.type || 'info'}">${(ann.type || 'INFO').toUpperCase()}</span>
          <div style="display: flex; align-items: center; gap: 10px;">
            ${pinBadge}
            <span class="ann-date"><i class="fa-regular fa-clock"></i> ${new Date(ann.created_at || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          </div>
        </div>
        <h4 class="ann-title">${ann.title}</h4>
        <p class="ann-body">${ann.content}</p>
      </div>
    `;
  };

  // 2. HOMEPAGE VIEW: Limit homepage to max 3 announcements (e.g. pinned + latest) to prevent crowding
  const homepageItems = sortedAnnouncements.slice(0, 3);
  let homepageHTML = '';

  const homepagePinned = homepageItems.filter(ann => ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1);
  const homepageRegular = homepageItems.filter(ann => !(ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1));

  homepageHTML += homepagePinned.map((ann, idx) => renderCardHTML(ann, idx)).join('');

  if (homepagePinned.length > 0 && homepageRegular.length > 0) {
    homepageHTML += `
      <div class="announcement-divider">
        <span><i class="fa-regular fa-clock" style="font-size: 0.7rem; margin-right: 5px;"></i> Recent Updates</span>
      </div>
    `;
  }

  homepageHTML += homepageRegular.map((ann, idx) => renderCardHTML(ann, homepagePinned.length + idx)).join('');
  publicDisplay.innerHTML = homepageHTML;
}

// Open Modal & Load ALL Announcements (Pinned First)
function openAllAnnouncementsModal() {
  const modal = document.getElementById('allAnnouncementsModal');
  const modalList = document.getElementById('allAnnouncementsList');
  
  if (!modal || !modalList) return;

  const announcements = currentAnnouncementsList || [];

  if (announcements.length === 0) {
    modalList.innerHTML = `<p style="text-align: center; color: #64748b;">No announcements to display.</p>`;
  } else {
    const pinnedItems = announcements.filter(ann => ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1);
    const regularItems = announcements.filter(ann => !(ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1));

    const renderCardHTML = (ann, index) => {
      const isPinned = ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1;
      const pinBadge = isPinned 
        ? `<span class="ann-pinned-minimal" style="color: #ff6b00; font-size: 0.78rem; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; background: rgba(255, 107, 0, 0.1); padding: 2px 8px; border-radius: 6px;"><i class="fa-solid fa-thumbtack"></i> Pinned</span>` 
        : '';
      const pinnedClass = isPinned ? 'is-pinned-card' : '';

      return `
        <div class="announcement-card-public type-${ann.type || 'info'} ${pinnedClass}">
          <div class="ann-badge-row">
            <span class="ann-badge ann-badge-${ann.type || 'info'}">${(ann.type || 'INFO').toUpperCase()}</span>
            <div style="display: flex; align-items: center; gap: 10px;">
              ${pinBadge}
              <span class="ann-date"><i class="fa-regular fa-clock"></i> ${new Date(ann.created_at || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
            </div>
          </div>
          <h4 class="ann-title">${ann.title}</h4>
          <p class="ann-body">${ann.content}</p>
        </div>
      `;
    };

    let modalHTML = '';
    modalHTML += pinnedItems.map((ann, idx) => renderCardHTML(ann, idx)).join('');

    if (pinnedItems.length > 0 && regularItems.length > 0) {
      modalHTML += `
        <div class="announcement-divider" style="margin: 8px 0;">
          <span><i class="fa-regular fa-clock" style="font-size: 0.7rem; margin-right: 5px;"></i> Other Announcements</span>
        </div>
      `;
    }

    modalHTML += regularItems.map((ann, idx) => renderCardHTML(ann, pinnedItems.length + idx)).join('');
    modalList.innerHTML = modalHTML;
  }

  modal.classList.remove('is-hidden');
  document.body.style.overflow = 'hidden'; // Prevent background scrolling
}

// Close Modal Handler
function closeAllAnnouncementsModal() {
  const modal = document.getElementById('allAnnouncementsModal');
  if (modal) {
    modal.classList.add('is-hidden');
    document.body.style.overflow = ''; // Restore background scrolling
  }
}


/* ============================================================
   EDIT & MODAL HELPERS
   ============================================================ */

// Populate fields for Editing
async function startEditAnnouncement(id) {
  if (typeof db === 'undefined' || !db) return;

  try {
    const { data: ann, error } = await db
      .from('Announcement')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !ann) return;

    // Set or create hidden editing ID input
    let editInput = document.getElementById('editingAnnouncementId');
    if (!editInput) {
      editInput = document.createElement('input');
      editInput.type = 'hidden';
      editInput.id = 'editingAnnouncementId';
      document.getElementById('announcementForm').appendChild(editInput);
    }
    editInput.value = ann.id;

    // Populate form inputs
    document.getElementById('announcementTitle').value = ann.title || '';
    document.getElementById('announcementType').value = ann.type || 'info';
    document.getElementById('announcementContent').value = ann.content || '';

    // POPULATE PINNED CHECKBOX ACCORDINGLY
    const pinCheckbox = document.getElementById('announcementIsPinned');
    if (pinCheckbox) {
      pinCheckbox.checked = (ann.is_pinned === true || ann.is_pinned === 'true' || ann.is_pinned === 1);
    }

    // Change button text to indicate update mode
    const publishBtn = document.querySelector('#announcementForm button[type="submit"]');
    if (publishBtn) publishBtn.textContent = "Update Announcement";

    // Smooth scroll to form
    document.getElementById('announcementForm').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    console.error("Edit load failed:", err);
  }
}

/* ============================================================
  CONFIRMATION & ALERT MODALS POPUP MESSAGE FOR ANNOUNCEMENTS
   ============================================================ */

function showCustomConfirm(message, confirmText = "Yes, Delete", type = "warning") {
  return new Promise((resolve) => {
    const modal = document.getElementById('customConfirmModal');
    const msgEl = document.getElementById('confirmModalText');
    const iconEl = document.getElementById('confirmModalIcon');
    const cancelBtn = document.getElementById('btnConfirmCancel');
    const okBtn = document.getElementById('btnConfirmOk');

    msgEl.innerHTML = message;
    okBtn.textContent = confirmText;
    cancelBtn.style.display = 'inline-block';

    // Set Icon and Button Themes
    if (type === 'danger' || type === 'warning') {
      iconEl.className = 'custom-modal-icon warning';
      iconEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
      okBtn.className = 'btn-modal-action danger';
    } else {
      iconEl.className = 'custom-modal-icon info';
      iconEl.innerHTML = '<i class="fa-solid fa-circle-info"></i>';
      okBtn.className = 'btn-modal-action primary';
    }

    modal.style.display = 'flex';

    const cleanup = () => {
      modal.style.display = 'none';
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
    };

    const onOk = () => { cleanup(); resolve(true); };
    const onCancel = () => { cleanup(); resolve(false); };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
  });
}

function showCustomAlert(message, type = "success") {
  return new Promise((resolve) => {
    const modal = document.getElementById('customConfirmModal');
    const msgEl = document.getElementById('confirmModalText');
    const iconEl = document.getElementById('confirmModalIcon');
    const cancelBtn = document.getElementById('btnConfirmCancel');
    const okBtn = document.getElementById('btnConfirmOk');

    msgEl.innerHTML = message;
    okBtn.textContent = "OK";
    cancelBtn.style.display = 'none';

    if (type === 'success') {
      iconEl.className = 'custom-modal-icon success';
      iconEl.innerHTML = '<i class="fa-solid fa-circle-check"></i>';
      okBtn.className = 'btn-modal-action success';
    } else {
      iconEl.className = 'custom-modal-icon warning';
      iconEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i>';
      okBtn.className = 'btn-modal-action danger';
    }

    modal.style.display = 'flex';

    const onOk = () => {
      modal.style.display = 'none';
      okBtn.removeEventListener('click', onOk);
      resolve(true);
    };

    okBtn.addEventListener('click', onOk);
  });
}

/* ============================================================
   UPDATED DELETE & POST HANDLERS POPUP MESSAGE FOR ANNOUNCEMENTS
   ============================================================ */

// Delete Announcement Handler
async function deleteAnnouncement(id) {
  const confirmed = await showCustomConfirm("Are you sure you want to delete this announcement permanently?", "Yes", "danger");
  if (!confirmed) return;

  try {
    const { error } = await db
      .from('Announcement')
      .delete()
      .eq('id', id);

    if (error) {
      await showCustomAlert("Delete failed: " + error.message, "danger");
    } else {
      await loadAnnouncementsFromDatabase();
      await showCustomAlert("Announcement deleted successfully!", "success");
    }
  } catch (err) {
    console.error("Error deleting announcement:", err);
  }
}


// HANDLE CANCEL BUTTON
function cancelEditAnnouncement() {
  const editInput = document.getElementById('editingAnnouncementId');
  if (editInput) editInput.value = '';
  
  const submitBtn = document.querySelector('#announcementForm button[type="submit"]');
  if (submitBtn) submitBtn.textContent = "Publish Announcement";

  document.getElementById('announcementForm').reset();
}






// Service Worker for DMMA MTAC PWA App Mode STANDALONE INSTALL
const CACHE_NAME = 'dmma-mtac-v1';

// 1. Files required for offline loading
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/styles.css',
  '/script.js',
  '/manifest.json',
  '/img/logo.png',
  // Include FontAwesome or icon CDN files if locally stored, plus main fallback images
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css'
];

// 2. INSTALL EVENT: Pre-cache core files immediately
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[PWA SW] Pre-caching offline assets...');
      return cache.addAll(ASSETS_TO_CACHE);
    }).then(() => self.skipWaiting())
  );
});

// 3. ACTIVATE EVENT: Clean up old cache versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            console.log('[PWA SW] Removing old cache:', cache);
            return caches.delete(cache);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 4. FETCH EVENT: Stale-While-Revalidate / Cache First Strategy
self.addEventListener('fetch', (event) => {
  // Ignore non-GET requests (e.g. Supabase POST/UPDATE calls)
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      // Fetch from network and update cache in the background
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          // If valid response, update the cache with the fresh copy
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          // Network failed, fallback is handled by cachedResponse below
        });

      // Return cached version immediately if available, otherwise wait for network fetch
      return cachedResponse || fetchPromise;
    })
  );
});


//INSTALL BUTTON ADD HOMESCREEN
let deferredPrompt = null;

// Catch the Chrome / Android PWA Install Event
// Function to detect iOS / Safari
function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
}

function isAppInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

// 1. Chrome / Android / Chromium-based browsers
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;

  if (!isAppInstalled() && sessionStorage.getItem('pwa_toast_dismissed') !== 'true') {
    const toast = document.getElementById('pwaInstallToast');
    if (toast) toast.classList.remove('is-hidden');
  }
});

// 2. Safari / iOS Fallback on Page Load
document.addEventListener('DOMContentLoaded', () => {
  // If user is on iOS Safari and app is not installed yet
  if (isIOS() && !isAppInstalled() && sessionStorage.getItem('pwa_toast_dismissed') !== 'true') {
    const toast = document.getElementById('pwaInstallToast');
    if (toast) {
      // Show toast on iOS Safari
      toast.classList.remove('is-hidden');
    }
  }
});

// 3. Updated Install Trigger Button Handler
function triggerPWAInstall() {
  const toast = document.getElementById('pwaInstallToast');

  if (deferredPrompt) {
    // Chrome / Android standard prompt
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then((choiceResult) => {
      if (choiceResult.outcome === 'accepted') {
        console.log('PWA installation accepted');
      }
      deferredPrompt = null;
      if (toast) toast.classList.add('is-hidden');
    });
  } else if (isIOS()) {
    // iOS Safari step-by-step instruction alert
    alert('To install DMMA MTAC App on iOS:\n1. Tap the Share button (square with arrow pointing up)\n2. Scroll down and tap "Add to Home Screen"');
  } else {
    // Other unsupported browsers
    alert('To install this app, please use your browser settings menu and select "Add to Home Screen" or "Install App".');
  }
}

// Triggered when user clicks "X" inside the toast
function dismissPWAToast() {
  const toast = document.getElementById('pwaInstallToast');
  if (toast) {
    toast.classList.add('is-hidden');
    sessionStorage.setItem('pwa_toast_dismissed', 'true');
  }
}



// ===================================================
// INTERACTIVE PERSONNEL ORG CHART (ZOOM, PAN & SVG)
// ===================================================

const DMMA_ORG_DATA = {
  id: 'vp-mtac',
  initials: 'RS',
  name: 'C/O Rutherford T. Sabrido',
  role: 'VP for Training & Assessment Center',
  sub: 'DMMA-MTAC Davao',
  color: '#9a4d09', // Warm Amber/Brown
  mobile: '0969 175 7649',
  email: 'sabrido.rt@dmmacsp.edu',
  photo: '', // Optional: 'img/sabrido.jpg'
  children: [
    {
      id: 'aeo',
      initials: 'EA',
      name: 'Ms. Em Ar R. Aranjuez',
      role: 'Administrative Executive Officer',
      sub: 'Administration & Records',
      color: '#8c9b0f', // Olive Gold
      mobile: '0969 175 7649',
      email: 'aranjuez.ea@dmmacsp.edu',
      photo: '',
      children: [
        {
          id: 'registrar',
          initials: 'RG',
          name: 'Training Registrar',
          role: 'Enrollment & MARINA MISMO',
          sub: 'Registrar Office',
          color: '#0747a6',
          mobile: '',
          email: 'registrar@dmmacsp.edu',
          children: []
        },
        {
          id: 'accounting',
          initials: 'AC',
          name: 'Finance & Cashier',
          role: 'Assessment & Billing',
          sub: 'Finance Unit',
          color: '#5b0e91',
          mobile: '',
          email: 'accounting@dmmacsp.edu',
          children: []
        }
      ]
    },
    {
      id: 'training-dir',
      initials: 'TD',
      name: 'Training Director',
      role: 'STCW Course Supervisor',
      sub: 'Deck & Engine Modules',
      color: '#28a728', // Emerald Green
      mobile: '',
      email: 'training@dmmacsp.edu',
      children: [
        {
          id: 'sim-head',
          initials: 'SH',
          name: 'Simulator Coordinator',
          role: 'Bridge & Engine Simulators',
          sub: 'Practical Assessment',
          color: '#a81313',
          mobile: '',
          email: 'simulators@dmmacsp.edu',
          children: []
        }
      ]
    },
    {
      id: 'qmr',
      initials: 'QM',
      name: 'Quality Management Rep.',
      role: 'ISO & MARINA Compliance',
      sub: 'Quality Assurance',
      color: '#059669', // Teal Green
      mobile: '',
      email: 'qmr@dmmacsp.edu',
      children: []
    },
    {
      id: 'assessors',
      initials: 'CA',
      name: 'Certified Assessors',
      role: 'Master Mariners & Chief Eng.',
      sub: 'Practical & Written Exams',
      color: '#0284c7', // Ocean Blue
      mobile: '',
      email: 'assessors@dmmacsp.edu',
      children: []
    }
  ]
};

(function initInteractiveOrgChart() {
  const viewport = document.getElementById('orgViewport');
  const stage = document.getElementById('orgStage');
  const treeEl = document.getElementById('orgTree');
  const svgEl = document.getElementById('orgConnectors');
  if (!viewport || !stage || !treeEl || !svgEl) return;

  let scale = 1;
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let startX = 0;
  let startY = 0;

  // 1. Render Recursive Tree Nodes
  function buildNodeHTML(node, hasParent = false) {
    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const avatarInner = node.photo
      ? `<img src="${node.photo}" alt="${node.name}" />`
      : node.initials;

    const childrenHTML = hasChildren
      ? `<div class="org-children-row">${node.children.map(c => buildNodeHTML(c, true)).join('')}</div>`
      : '';

    return `
      <div class="org-branch">
        <div class="org-node-card" data-node-id="${node.id}" style="border-top: 3px solid ${node.color};">
          ${hasParent ? `<span class="org-dot-top" style="background:${node.color};"></span>` : ''}
          <div class="org-avatar" style="background:${node.color};">${avatarInner}</div>
          <div class="org-name">${node.name}</div>
          <div class="org-role" style="color:${node.color};">${node.role}</div>
          <div class="org-sub">${node.sub || ''}</div>
          ${hasChildren ? `<span class="org-dot-bottom" style="background:${node.color};"></span>` : ''}
        </div>
        ${childrenHTML}
      </div>
    `;
  }

  treeEl.innerHTML = buildNodeHTML(DMMA_ORG_DATA, false);

  // 2. Draw Smooth Curved SVG Lines Between Parent & Child Cards
  function drawConnectors() {
    svgEl.innerHTML = '';
    const stageRect = stage.getBoundingClientRect();

    function connectNode(node) {
      if (!node.children || !node.children.length) return;
      const parentEl = treeEl.querySelector(`[data-node-id="${node.id}"]`);
      if (!parentEl) return;

      const pRect = parentEl.getBoundingClientRect();
      const x1 = (pRect.left + pRect.width / 2 - stageRect.left) / scale;
      const y1 = (pRect.bottom - stageRect.top) / scale;

      node.children.forEach(child => {
        const childEl = treeEl.querySelector(`[data-node-id="${child.id}"]`);
        if (childEl) {
          const cRect = childEl.getBoundingClientRect();
          const x2 = (cRect.left + cRect.width / 2 - stageRect.left) / scale;
          const y2 = (cRect.top - stageRect.top) / scale;
          const midY = (y1 + y2) / 2;

          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`);
          path.setAttribute('fill', 'none');
          path.setAttribute('stroke', '#94a3b8');
          path.setAttribute('stroke-width', '1.6');
          svgEl.appendChild(path);
        }
        connectNode(child);
      });
    }

    connectNode(DMMA_ORG_DATA);
  }

  // 3. Apply Transform & Fit Chart Responsively to Screen Size
  function applyTransform() {
    stage.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  }

  function fitToViewport() {
    scale = 1;
    panX = 0;
    panY = 0;
    applyTransform();

    const vpWidth = viewport.clientWidth;
    const vpHeight = viewport.clientHeight;
    const stageWidth = stage.scrollWidth;
    const stageHeight = stage.scrollHeight;

    // Auto-scale on smaller mobile/tablet screens so full hierarchy fits cleanly
    const fitScale = Math.min(1, (vpWidth - 24) / stageWidth, (vpHeight - 24) / stageHeight);
    scale = Math.max(0.42, Number(fitScale.toFixed(2)));
    panX = (vpWidth - stageWidth * scale) / 2;
    panY = Math.max(12, (vpHeight - stageHeight * scale) / 2);

    applyTransform();
    drawConnectors();
  }

  // 4. Zoom Buttons & Mouse Wheel Zoom
  function zoomBy(delta) {
    const prevScale = scale;
    scale = Math.min(1.8, Math.max(0.35, Number((scale + delta).toFixed(2))));
    const vpCenterX = viewport.clientWidth / 2;
    const vpCenterY = viewport.clientHeight / 2;
    panX = vpCenterX - ((vpCenterX - panX) / prevScale) * scale;
    panY = vpCenterY - ((vpCenterY - panY) / prevScale) * scale;
    applyTransform();
  }

  document.getElementById('orgZoomIn')?.addEventListener('click', () => zoomBy(0.15));
  document.getElementById('orgZoomOut')?.addEventListener('click', () => zoomBy(-0.15));
  document.getElementById('orgZoomReset')?.addEventListener('click', fitToViewport);

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 0.1 : -0.1);
  }, { passive: false });

  // 5. Mouse & Touch Drag Panning
  viewport.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.org-controls') || e.target.closest('.org-detail-toast')) return;
    isDragging = true;
    startX = e.clientX - panX;
    startY = e.clientY - panY;
    viewport.setPointerCapture(e.pointerId);
  });

  viewport.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    panX = e.clientX - startX;
    panY = e.clientY - startY;
    applyTransform();
  });

  viewport.addEventListener('pointerup', (e) => {
    isDragging = false;
    viewport.releasePointerCapture(e.pointerId);
  });

  // 6. Click Card to View Contact Info (Mobile / Email)
  function findNodeById(node, id) {
    if (node.id === id) return node;
    for (const child of node.children || []) {
      const found = findNodeById(child, id);
      if (found) return found;
    }
    return null;
  }

  treeEl.addEventListener('click', (e) => {
    const card = e.target.closest('.org-node-card');
    if (!card) return;
    const person = findNodeById(DMMA_ORG_DATA, card.dataset.nodeId);
    if (!person) return;

    const toast = document.getElementById('orgDetailToast');
    const content = document.getElementById('orgDetailContent');
    if (toast && content) {
      content.innerHTML = `
        <div style="font-weight:800; color:#0f172a; font-size:0.92rem; margin-bottom:2px;">${person.name}</div>
        <div style="font-weight:700; color:${person.color}; font-size:0.76rem; margin-bottom:8px;">${person.role}</div>
        ${person.mobile ? `<div style="font-size:0.78rem; color:#334155; margin-bottom:4px;"><i class="fa-solid fa-phone" style="width:16px;"></i> ${person.mobile}</div>` : ''}
        ${person.email ? `<div style="font-size:0.78rem; color:#334155;"><i class="fa-solid fa-envelope" style="width:16px;"></i> ${person.email}</div>` : ''}
      `;
      toast.classList.remove('is-hidden');
    }
  });

  window.closeOrgDetailToast = function() {
    document.getElementById('orgDetailToast')?.classList.add('is-hidden');
  };

  // Initialize & Re-fit on Resize
  requestAnimationFrame(fitToViewport);
  window.addEventListener('resize', fitToViewport);
})();



// ===================================================
// AUTO CHRISTMAS OVERLAY (DECEMBER ONLY)
// Touches ONLY the background & non-blocking decorations
// ===================================================
(function initChristmasTheme() {
  const params = new URLSearchParams(window.location.search);
  const isDecember = new Date().getMonth() === 11; // 11 = December
  const enableXmas =
    params.get('xmas') === '1' || (isDecember && params.get('xmas') !== '0');

  if (!enableXmas) return;

  document.body.classList.add('christmas-theme');

  // 1. Fixed Decorative Overlay (Does NOT block clicks)
  const overlay = document.createElement('div');
  overlay.className = 'xmas-overlay';
  overlay.setAttribute('aria-hidden', 'true');

  // Falling snowflakes (varied sizes & speeds)
  const flakeCount = window.innerWidth < 600 ? 24 : 45;
  const symbols = ['❄', '❅', '•', '❄'];
  for (let i = 0; i < flakeCount; i++) {
    const flake = document.createElement('span');
    flake.className = 'xmas-flake';
    flake.style.left = `${Math.random() * 100}%`;
    flake.style.fontSize = `${10 + Math.random() * 14}px`;
    flake.style.opacity = `${0.45 + Math.random() * 0.5}`;
    flake.style.animationDuration = `${7 + Math.random() * 11}s`;
    flake.style.animationDelay = `-${Math.random() * 12}s`;
    flake.textContent = symbols[Math.floor(Math.random() * symbols.length)];
    overlay.appendChild(flake);
  }

  // Hanging top-corner ornaments (left & right edges)
  const ornaments = document.createElement('div');
  ornaments.className = 'xmas-ornaments';
  ornaments.innerHTML = `
    <div class="xmas-hang xmas-hang-left-1"><span class="xmas-string"></span><span class="xmas-bauble bauble-red"></span></div>
    <div class="xmas-hang xmas-hang-left-2"><span class="xmas-string"></span><span class="xmas-bauble bauble-gold"></span></div>
    <div class="xmas-hang xmas-hang-right-1"><span class="xmas-string"></span><span class="xmas-bauble bauble-green"></span></div>
    <div class="xmas-hang xmas-hang-right-2"><span class="xmas-string"></span><span class="xmas-bauble bauble-red"></span></div>
  `;
  overlay.appendChild(ornaments);

  // Subtle Christmas trees framing the bottom corners
  const corners = document.createElement('div');
  corners.className = 'xmas-corner-trees';
  corners.innerHTML = `
    <div class="xmas-tree-left">🎄</div>
    <div class="xmas-tree-right">🎄</div>
  `;
  overlay.appendChild(corners);

  document.body.appendChild(overlay);
})();