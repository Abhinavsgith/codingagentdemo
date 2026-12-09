describe('Book Favorites App', () => {
  // generate a random username and password for the e2e tests
  const username = `e2euser${Math.floor(Math.random() * 1000)}`;
  const password = `e2epass${Math.floor(Math.random() * 1000)}`;
  const user = { username, password };

  beforeEach(() => {
    cy.visit('http://localhost:5173');
  });

  it('should allow a new user to register and login', () => {
    cy.contains('Create Account').click();
    cy.get('input[name="username"]').type(user.username);
    cy.get('input[name="password"]').type(user.password);
    cy.get('button#register').click();
    cy.contains('Registration successful! You can now log in.').should('exist');
    // wait for a bit to ensure the success message is visible
    cy.wait(2000);
    cy.get('input[name="username"]').type(user.username);
    cy.get('input[name="password"]').type(user.password);
    cy.get('button#login').click();
    cy.contains(`Hi, ${user.username}`).should('exist');
    cy.contains('Favorites').should('exist');
  });

  it('should show books and allow adding to favorites', () => {
    cy.intercept('POST', '**/api/favorites').as('addFavorite');
    // Login first
    cy.contains('Login').click();
    cy.get('input[name="username"]').type(user.username);
    cy.get('input[name="password"]').type(user.password);
    cy.get('button#login').click();
    cy.contains('Books').click();
    cy.contains('h2', 'Books').should('exist');
    cy.get('button').contains('Add to Favorites').first().click();
    cy.wait('@addFavorite');
    cy.get('a#favorites-link').click();
    cy.get('h2').contains('My Favorite Books').should('exist');
  });

  it('removes a favorite, keeps other favorites, and allows it to be added again', () => {
    cy.intercept('POST', '**/api/favorites').as('addFavorite');
    cy.intercept('GET', '**/api/favorites').as('getFavorites');
    cy.intercept('DELETE', '**/api/favorites').as('removeFavorite');
    cy.intercept({ method: 'DELETE', url: '**/api/favorites', times: 1 }, { statusCode: 500 }).as('failedRemoval');

    cy.contains('Login').click();
    cy.get('input[name="username"]').type(user.username);
    cy.get('input[name="password"]').type(user.password);
    cy.get('button#login').click();
    cy.contains('Books').click();
    cy.wait('@getFavorites');
    cy.contains('button', 'Add to Favorites').first().click();
    cy.wait('@addFavorite');
    cy.wait('@getFavorites');
    cy.get('a#favorites-link').click();
    cy.wait('@getFavorites');

    cy.get('li').should('have.length.at.least', 2);
    cy.get('li').first().find('strong').invoke('text').then(title => {
      cy.get('li').eq(1).find('strong').invoke('text').then(otherTitle => {
        cy.contains('li', title).contains('button', 'Remove from favorites').click();
        cy.wait('@failedRemoval');
        cy.get('[role="alert"]').should('contain', 'Failed to remove favorite');
        cy.contains('li', title).should('exist');

        cy.contains('li', title).contains('button', 'Remove from favorites').click();
        cy.wait('@removeFavorite').its('response.statusCode').should('eq', 200);
        cy.contains('li', title).should('not.exist');
        cy.contains('li', otherTitle).should('exist');
        cy.reload();
        cy.wait('@getFavorites');
        cy.contains('li', title).should('not.exist');
        cy.contains('li', otherTitle).should('exist');

        cy.contains('Books').click();
        cy.wait('@getFavorites');
        cy.contains(title).parent().contains('button', 'Add to Favorites').click();
        cy.wait('@addFavorite');
        cy.wait('@getFavorites');
        cy.get('a#favorites-link').click();
        cy.wait('@getFavorites');
        cy.contains('li', title).should('exist');
        cy.contains('li', title).contains('button', 'Remove from favorites').click();
        cy.wait('@removeFavorite');
        cy.contains('li', otherTitle).contains('button', 'Remove from favorites').click();
        cy.wait('@removeFavorite');
        cy.contains('No favorite books yet.').should('exist');
      });
    });
  });

  it('should logout and protect routes', () => {
    // Login first
    cy.contains('Login').click();
    cy.get('input[name="username"]').type(user.username);
    cy.get('input[name="password"]').type(user.password);
    cy.get('button#login').click();
    cy.get('button#logout').click();
    cy.contains('Login').should('exist');
    cy.visit('http://localhost:5173/books');
    cy.url().should('eq', 'http://localhost:5173/');
  });
});
