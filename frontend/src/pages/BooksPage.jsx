import "./BooksPage.css";


import background from "../assets/images/Nezacalo-to/paper-background.png";

import windowShadow from "../assets/overlays/window-shadow.png";
import watercolorCorners from "../assets/overlays/watercolor-corners.png";
import watercolorCornersBack from "../assets/overlays/watercolor-corners-back.png";
import dustTexture from "../assets/overlays/window-dust.png";


import LibraryLogo from "../components/LibraryLogo";
import BookGrid from "../components/BookGrid";
import CommentPanel from "../components/CommentPanel";
import commentsImage from "../assets/images/comments.png";
import GoldenDust from "../components/GoldenDust";
import GoldenGlow from "../components/GoldenGlow";
import BackButton from "../components/BackButton";


function BooksPage() {

    return (

        <main className="books-page">


            {/* =================================================
                BACKGROUND
            ================================================= */}

            <img
                src={background}
                alt=""
                className="paper-background"
            />


            {/* =================================================
                BACK WATERCOLOR
            ================================================= */}

            <img
                src={watercolorCornersBack}
                alt=""
                className="watercolor-corners-back"
            />


            {/* =================================================
                FRONT WATERCOLOR
            ================================================= */}

            <img
                src={watercolorCorners}
                alt=""
                className="watercolor-corners"
            />


            {/* =================================================
                WINDOW SHADOW
            ================================================= */}

            <img
                src={windowShadow}
                alt=""
                className="window-shadow shadow-back"
            />

            <img
                src={windowShadow}
                alt=""
                className="window-shadow shadow-front"
            />


            {/* =================================================
                DUST TEXTURE
            ================================================= */}

            <img
                src={dustTexture}
                alt=""
                className="window-dust"
            />


            {/* =================================================
                ANIMATED PARTICLES
            ================================================= */}

            <GoldenDust />

            <GoldenGlow />


            {/* =================================================
                SOFT VIGNETTE
            ================================================= */}

            <div className="page-vignette"></div>


            {/* =================================================
                CONTENT
            ================================================= */}

            <BackButton
                to="/"
                color="#d9c39b"
                hoverColor="#f0e4cf"
            />

            <LibraryLogo />

            <BookGrid />

            {/* Samostatné komentáře pro hlavní rozcestník knih */}
            <CommentPanel
                targetType="books_home"
                theme="library"
                triggerClassName="books-home-comments-trigger"
                triggerContent={
                    <img
                        src={commentsImage}
                        alt="Komentáře"
                        className="books-home-comments-trigger-image"
                    />
                }
            />

        </main>

    );

}


export default BooksPage;