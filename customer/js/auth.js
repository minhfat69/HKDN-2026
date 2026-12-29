/*==================================================
                AUTH
==================================================*/


/*==================================================
                CURRENT USER
==================================================*/

function getCurrentUser(){

    return JSON.parse(

        localStorage.getItem(USER_KEY) || "null"

    );

}

function getToken(){

    return localStorage.getItem(TOKEN_KEY);

}

function isLogin(){

    return !!getToken();

}

/*==================================================
                LOGIN
==================================================*/

async function login(account,password){

    try{

        const result = await api(

            "/api/auth/login",

            {

                method:"POST",

                body:JSON.stringify({

                    account,

                    password

                })

            }

        );

        localStorage.setItem(

            TOKEN_KEY,

            result.token

        );

        localStorage.setItem(

            USER_KEY,

            JSON.stringify(result.user)

        );

        showToast(

            result.message ||

            "Đăng nhập thành công"

        );

        setTimeout(()=>{

            location.href="index.html";

        },600);

    }

    catch(error){

        showToast(

            error.message ||

            "Đăng nhập thất bại"

        );

    }

}

/*==================================================
                REGISTER
==================================================*/

async function register(data){

    try{

        const result = await api(

            "/api/auth/register",

            {

                method:"POST",

                body:JSON.stringify(data)

            }

        );

        showToast(

            result.message ||

            "Đăng ký thành công"

        );

        setTimeout(()=>{

            location.href="login.html";

        },700);

    }

    catch(error){

        showToast(

            error.message

        );

    }

}

/*==================================================
                LOGOUT
==================================================*/

function logout(){

    localStorage.removeItem(

        TOKEN_KEY

    );

    localStorage.removeItem(

        USER_KEY

    );

    showToast(

        "Đã đăng xuất"

    );

    setTimeout(()=>{

        location.href="login.html";

    },500);

}

/*==================================================
            REQUIRE LOGIN
==================================================*/

function requireLogin(){

    if(!isLogin()){

        showToast(

            "Vui lòng đăng nhập"

        );

        setTimeout(()=>{

            location.href="login.html";

        },500);

    }

}

/*==================================================
            HEADER USER
  (Ưu tiên dùng updateHeader chuẩn của app.js — không ghi đè để tránh hiện lại nút Đăng xuất)
==================================================*/

if (typeof window.updateHeader !== "function") {
    window.updateHeader = function updateHeader() {
        const user = getCurrentUser();
        const username = document.getElementById("username");
        const loginBtn = document.getElementById("loginBtn");
        const settingsLink = document.querySelector(".settings-link");
        const pointsHeader = document.getElementById("pointsHeader");

        if (!user) {
            if (username) username.textContent = "Khách";
            if (pointsHeader) pointsHeader.style.setProperty("display", "none", "important");
            if (settingsLink) settingsLink.style.setProperty("display", "none", "important");
            if (loginBtn) {
                loginBtn.style.removeProperty("display");
                loginBtn.textContent = "Đăng nhập";
                loginBtn.href = "login.html";
                loginBtn.onclick = null;
            }
            return;
        }

        if (username) username.textContent = user.fullName || user.username || "Khách";
        if (pointsHeader) pointsHeader.style.removeProperty("display");
        if (settingsLink) settingsLink.style.removeProperty("display");
        if (loginBtn) {
            loginBtn.style.setProperty("display", "none", "important");
            loginBtn.onclick = null;
        }
    };
}

/*==================================================
            AUTO LOGIN
==================================================*/

document.addEventListener("DOMContentLoaded", () => {
    if (typeof window.updateHeader === "function") {
        window.updateHeader();
    }
});